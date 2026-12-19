"""Sync file Excel dari folder Google Drive publik ke database.

Alur:
- GET  /v1/drive/files        -> daftar file di folder (rekursif), deteksi modul
- POST /v1/drive/sync         -> unduh file, jalankan pipeline import modul
- GET  /v1/drive/sync/{id}    -> progres + status (COMMITTED / FAILED) dari imports

Daftar file memakai Google Drive API v3 bila `drive_api_key` diset. Bila tidak,
fallback ke halaman publik `embeddedfolderview` (folder harus di-share
"anyone with link"). Unduhan file memakai endpoint unduh publik.
"""
import html as _html
import json
import re

import httpx
from fastapi import APIRouter, BackgroundTasks, Body, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_current_user, require_menu
from app.db.session import SessionLocal, get_db

router = APIRouter(prefix="/v1/drive", tags=["drive"])

# Urutan penting: modul dicek dari pola paling spesifik.
MODULES = [
    {"key": "oil", "label": "Report Analisa Oli",
     "description": "File report analisa oli (nama mengandung 'oli'/'oil'/'analisa'/'lab')"},
    {"key": "dbr", "label": "DBR Breakdown",
     "description": "File DBR Breakdown (nama mengandung 'DBR'/'breakdown')"},
    {"key": "ss", "label": "Suggestion System",
     "description": "File ReportSS / OutstandingSS / suggestion"},
    {"key": "manpower", "label": "Manpower Inovasi",
     "description": "File RptInnovatorMonthly / manpower"},
]
MODULE_LABEL = {m["key"]: m["label"] for m in MODULES}
SHEET_BY_MODULE = {"oil": "OIL", "dbr": "DBR", "ss": "SS", "manpower": "MANPOWER"}
MODULE_BY_SHEET = {v: k for k, v in SHEET_BY_MODULE.items()}
XLSX_MIMES = {
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
}


def detect_module(name: str) -> str | None:
    n = (name or "").lower()
    if "dbr" in n or "breakdown" in n:
        return "dbr"
    if "innovator" in n or "manpower" in n:
        return "manpower"
    if "reportss" in n or "outstanding" in n or "suggestion" in n:
        return "ss"
    if "oli" in n or "oil" in n or "analisa" in n or "lab" in n:
        return "oil"
    return None


def _decorate(files: list[dict]) -> list[dict]:
    out = []
    for f in files:
        mod = detect_module(f["name"])
        out.append({
            **f,
            "module": mod,
            "module_label": MODULE_LABEL.get(mod) if mod else None,
            "supported": bool(mod),
        })
    out.sort(key=lambda x: (not x["supported"], x["name"].lower()))
    return out


# ---------------------------------------------------------------- listing
_ENTRY_RE = re.compile(
    r'<div class="flip-entry" id="entry-([^"]+)"[^>]*>(.*?)'
    r'<div class="flip-entry-last-modified"><div>(.*?)</div>',
    re.S,
)
_HREF_RE = re.compile(r'href="([^"]+)"')
_TITLE_RE = re.compile(r'<div class="flip-entry-title">(.*?)</div>', re.S)
_TAG_RE = re.compile(r'<[^>]+>')
_FOLDER_RE = re.compile(r'/folders/([A-Za-z0-9_-]+)')
_FILE_RE = re.compile(r'/file/d/([A-Za-z0-9_-]+)')


async def _scrape_folder(folder_id: str, depth: int = 0) -> list[dict]:
    """Daftar file dari halaman embedded folder publik (tanpa API key)."""
    url = f"https://drive.google.com/embeddedfolderview?id={folder_id}#list"
    async with httpx.AsyncClient(follow_redirects=True, timeout=60) as c:
        r = await c.get(url)
        r.raise_for_status()
        page = r.text
    files: list[dict] = []
    for entry_id, body, modified in _ENTRY_RE.findall(page):
        href_m = _HREF_RE.search(body)
        title_m = _TITLE_RE.search(body)
        href = _html.unescape(href_m.group(1)) if href_m else ""
        name = _html.unescape(_TAG_RE.sub("", title_m.group(1)).strip()) if title_m else entry_id
        f_m = _FOLDER_RE.search(href)
        if f_m and depth < 2:
            files.extend(await _scrape_folder(f_m.group(1), depth + 1))
            continue
        if f_m:  # kedalaman maksimum, folder dilewati
            continue
        id_m = _FILE_RE.search(href)
        file_id = id_m.group(1) if id_m else entry_id
        files.append({
            "id": file_id,
            "name": name,
            "mime_type": None,
            "modified_time": (modified or "").strip() or None,
            "size": None,
        })
    return files


async def _api_folder(folder_id: str, depth: int = 0) -> list[dict]:
    """Daftar file via Google Drive API v3 (butuh drive_api_key)."""
    url = "https://www.googleapis.com/drive/v3/files"
    params = {
        "q": f"'{folder_id}' in parents and trashed=false",
        "key": settings.drive_api_key,
        "fields": "files(id,name,mimeType,modifiedTime,size)",
        "pageSize": 1000,
        "supportsAllDrives": "true",
        "includeItemsFromAllDrives": "true",
    }
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.get(url, params=params)
        r.raise_for_status()
        items = r.json().get("files", [])
    files: list[dict] = []
    for it in items:
        if it.get("mimeType") == "application/vnd.google-apps.folder":
            if depth < 3:
                files.extend(await _api_folder(it["id"], depth + 1))
            continue
        files.append({
            "id": it["id"],
            "name": it.get("name", ""),
            "mime_type": it.get("mimeType"),
            "modified_time": it.get("modifiedTime"),
            "size": it.get("size"),
        })
    return files


async def list_drive_files(folder_id: str | None = None) -> tuple[list[dict], str]:
    fid = folder_id or settings.drive_folder_id
    if settings.drive_api_key:
        try:
            return await _api_folder(fid), "api"
        except Exception:  # noqa: BLE001 — fallback ke halaman publik
            pass
    return await _scrape_folder(fid), "public"


# ---------------------------------------------------------------- download
async def download_pub_file(file_id: str) -> bytes:
    """Unduh file publik Google Drive berdasarkan file id."""
    url = "https://drive.usercontent.google.com/download"
    params = {"id": file_id, "export": "download", "confirm": "t"}
    async with httpx.AsyncClient(follow_redirects=True, timeout=180) as c:
        r = await c.get(url, params=params)
        r.raise_for_status()
        ct = (r.headers.get("content-type") or "").lower()
        body = r.content
        if "text/html" in ct and b"<form" in body[:5000].lower():
            # Halaman konfirmasi virus scan untuk file besar.
            action_m = re.search(rb'<form[^>]+action="([^"]+)"', body, re.I)
            if not action_m:
                raise HTTPException(502, "Google Drive mengembalikan halaman konfirmasi yang tidak dikenali")
            action = _html.unescape(action_m.group(1).decode())
            hidden = dict(
                (k.decode(), _html.unescape(v.decode()))
                for k, v in re.findall(
                    rb'<input[^>]+name="([^"]+)"[^>]+value="([^"]*)"', body, re.I)
            )
            r2 = await c.get(action, params=hidden)
            r2.raise_for_status()
            body = r2.content
        if not body:
            raise HTTPException(502, "File Google Drive kosong atau tidak dapat diakses")
        return body


# ---------------------------------------------------------------- runner
async def _run_sync(import_id: str, module: str, filename: str,
                    content: bytes, username: str):
    try:
        if module == "oil":
            from app.api.v1.imports import _run_commit
            await _run_commit(import_id, content)
        elif module == "dbr":
            from app.api.v1.dbr import _run as dbr_run
            await dbr_run(import_id, content)
        elif module == "ss":
            from app.api.v1.ss import _run as ss_run
            await ss_run(import_id, [(filename, content)])
        elif module == "manpower":
            from app.api.v1.manpower import _run as mp_run
            await mp_run(import_id, [(filename, content)], None, username)
        else:
            raise ValueError(f"modul tidak didukung: {module}")
    except Exception as e:  # noqa: BLE001
        async with SessionLocal() as db:
            await db.execute(text(
                "UPDATE imports SET status='FAILED', errors=CAST(:e AS jsonb) WHERE id=:i "
                "AND status <> 'COMMITTED'"),
                {"e": json.dumps({"error": str(e)}), "i": import_id})
            await db.commit()


# ---------------------------------------------------------------- endpoints
@router.get("/files", dependencies=[Depends(require_menu("import", "view"))])
async def drive_files(db: AsyncSession = Depends(get_db)):
    try:
        files, mode = await list_drive_files()
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Gagal membaca folder Google Drive: {e}")
    out = _decorate(files)
    # Info sync terakhir per file (dari riwayat imports).
    sync_rows = (await db.execute(text(
        "SELECT id, drive_file_id, drive_modified_time, status, created_at "
        "FROM imports WHERE drive_file_id IS NOT NULL ORDER BY created_at DESC"))).mappings().all()
    last_committed: dict[str, dict] = {}
    in_progress: set[str] = set()
    for r in sync_rows:
        fid = r["drive_file_id"]
        if r["status"] == "PROCESSING":
            in_progress.add(fid)
        if r["status"] == "COMMITTED" and fid not in last_committed:
            last_committed[fid] = dict(r)
    for f in out:
        lc = last_committed.get(f["id"])
        f["synced"] = bool(lc)
        f["last_sync_at"] = lc["created_at"].isoformat() if lc and lc.get("created_at") else None
        f["last_sync_import_id"] = str(lc["id"]) if lc else None
        f["changed_since_sync"] = bool(
            lc and f.get("modified_time") and lc.get("drive_modified_time")
            and f["modified_time"] != lc["drive_modified_time"])
        f["in_progress"] = f["id"] in in_progress
    hint = None
    if not out:
        hint = ("Folder tidak menampilkan file. Pastikan folder di-share "
                "'Anyone with the link' (Viewer) atau isi GOOGLE_DRIVE_API_KEY.")
    return {
        "folder_id": settings.drive_folder_id,
        "folder_url": f"https://drive.google.com/drive/folders/{settings.drive_folder_id}",
        "mode": mode,
        "modules": MODULES,
        "files": out,
        "hint": hint,
    }


@router.post("/sync", dependencies=[Depends(require_menu("import", "add"))])
async def drive_sync(
    bg: BackgroundTasks,
    body: dict = Body(...),
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    file_id = str(body.get("file_id") or "").strip()
    file_name = str(body.get("file_name") or "").strip()
    modified_time = str(body.get("modified_time") or "").strip() or None
    force = bool(body.get("force"))
    if not file_id:
        raise HTTPException(400, "file_id wajib diisi")
    if not file_name or modified_time is None:
        # Lengkapi nama/modified time dari daftar folder.
        try:
            files, _ = await list_drive_files()
            hit = next((f for f in files if f["id"] == file_id), None)
            if hit:
                file_name = file_name or hit["name"]
                if modified_time is None:
                    modified_time = hit.get("modified_time")
        except Exception:  # noqa: BLE001
            pass
    if not file_name:
        file_name = f"{file_id}.xlsx"
    module = detect_module(file_name)
    if not module:
        raise HTTPException(400, f"Jenis file tidak dikenali untuk diupdate: {file_name}")
    if not force:
        running = (await db.execute(text(
            "SELECT id FROM imports WHERE drive_file_id=:f AND status='PROCESSING' "
            "ORDER BY created_at DESC LIMIT 1"), {"f": file_id})).scalar()
        if running:
            return {"status": "SKIPPED", "reason": "in_progress", "import_id": str(running),
                    "message": "File ini masih diproses. Tunggu sampai selesai."}
        prev = (await db.execute(text(
            "SELECT id, created_at FROM imports WHERE drive_file_id=:f AND status='COMMITTED' "
            "AND COALESCE(drive_modified_time,'') = COALESCE(:m,'') "
            "ORDER BY created_at DESC LIMIT 1"),
            {"f": file_id, "m": modified_time})).mappings().first()
        if prev:
            synced_at = prev["created_at"].isoformat() if prev["created_at"] else None
            return {"status": "SKIPPED", "reason": "already_synced",
                    "import_id": str(prev["id"]), "synced_at": synced_at,
                    "message": "File ini sudah disync dan tidak berubah sejak sync terakhir."}
    try:
        content = await download_pub_file(file_id)
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"Gagal mengunduh file dari Google Drive: {e}")
    if len(content) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, "File terlalu besar")
    sheet = SHEET_BY_MODULE[module]
    res = await db.execute(text(
        "INSERT INTO imports(filename,sheet,status,total_rows,uploaded_by,"
        "drive_file_id,drive_modified_time) "
        "VALUES (:fn,:sh,'PROCESSING',0,:u,:fid,:mt) RETURNING id"),
        {"fn": file_name[:300], "sh": sheet, "u": user["username"],
         "fid": file_id, "mt": modified_time})
    import_id = str(res.scalar_one())
    await db.commit()
    bg.add_task(_run_sync, import_id, module, file_name, content, user["username"])
    return {"import_id": import_id, "module": module, "module_label": MODULE_LABEL[module],
            "filename": file_name, "status": "PROCESSING"}


@router.get("/sync/{import_id}", dependencies=[Depends(require_menu("import", "view"))])
async def drive_sync_status(import_id: str, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(text(
        "SELECT id, filename, sheet, status, total_rows, ok_rows, fail_rows, "
        "processed_rows, errors, uploaded_by, created_at, "
        "drive_file_id, drive_modified_time "
        "FROM imports WHERE id=:i"), {"i": import_id})).mappings().first()
    if not row:
        raise HTTPException(404, "Import tidak ditemukan")
    d = dict(row)
    errs = d.get("errors")
    if isinstance(errs, str):
        try:
            errs = json.loads(errs)
        except Exception:  # noqa: BLE001
            errs = None
    d["errors"] = errs
    d["module"] = MODULE_BY_SHEET.get(d.get("sheet") or "", None)
    d["module_label"] = MODULE_LABEL.get(d["module"]) if d["module"] else None
    return d

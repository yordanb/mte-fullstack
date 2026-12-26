"""FUI Generate: payload prefill untuk halaman FUI (format A4 template oc-fui-html).

Endpoint hanya menyusun data (kontrak JSON sama dengan template HTML); cetak/PDF
dilakukan di browser memakai template `apps/web/public/fui/`.
"""
from datetime import date
import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user, require_menu
from app.db.session import get_db

log = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/fui/generate", tags=["fui"])

MONTHS_ID = ("Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
             "Jul", "Agu", "Sep", "Okt", "Nov", "Des")
ROMAN = ("I", "II", "III", "IV", "V", "VI",
         "VII", "VIII", "IX", "X", "XI", "XII")

MAX_DAILY = 8
MAX_FOLLOWUP = 4
MAX_OIL = 10
OIL_PARAMS = ("visc", "fuel", "soot", "oxi", "nitr", "water", "tbn",
              "si", "fe", "cu", "al", "cr", "pb", "na")


def _hm(v) -> str:
    """HM tanpa pemisah ribuan (21750), desimal dipertahankan bila ada."""
    if v is None or v == "":
        return ""
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    return str(int(f)) if f == int(f) else f"{f:g}"


def _num(v):
    """Angka bersih untuk JSON (Decimal -> float/int, None tetap None)."""
    if v is None:
        return None
    try:
        f = float(v)
    except (TypeError, ValueError):
        return v
    return int(f) if f == int(f) else f


def _dmy(v) -> str:
    if not v:
        return ""
    return f"{v.day:02d}/{v.month:02d}/{v.year}"


def _site(eq: dict) -> str:
    for key in ("lokasi", "cn_lokasi"):
        v = (eq.get(key) or "").strip()
        if v:
            return v.upper()
    return ""


@router.get("", dependencies=[Depends(require_menu("fuigenerate", "view"))])
async def generate(cn: str = Query(..., min_length=2),
                   db: AsyncSession = Depends(get_db),
                   user=Depends(get_current_user)):
    """Prefill FUI (report, machine, technical data analyst, daily breakdown, follow-up)."""
    unit = cn.strip().upper()

    eq_row = (await db.execute(text("SELECT * FROM equipment WHERE UPPER(cn)=:c"),
                               {"c": unit})).mappings().first()
    eq = dict(eq_row) if eq_row else {}

    # HM / SMR terakhir dari oil lab, fallback ke DBR.
    smr_raw = (await db.execute(text(
        "SELECT MAX(unit_time) FROM oil_lab_result WHERE UPPER(TRIM(vesselid))=:c"),
        {"c": unit})).scalar()
    if smr_raw is None:
        smr_raw = (await db.execute(text(
            "SELECT hm_start FROM dbr_records WHERE UPPER(cn)=:c "
            "ORDER BY date DESC, id DESC LIMIT 1"), {"c": unit})).scalar()
    smr = _hm(smr_raw)

    arrived = eq.get("arrived_hm")
    lifetime = smr
    if arrived not in (None, "") and smr:
        try:
            rest = float(smr_raw) - float(arrived)
            lifetime = _hm(max(rest, 0))
        except (TypeError, ValueError):
            pass

    # DBR terbaru (8 baris, urut kronologis seperti form).
    dbr_rows = (await db.execute(text(
        "SELECT date, cn, section, trouble, code, hm_start, loc, "
        "start_breakdown, start_time, finish_time, total, action, mechanic, gl "
        "FROM dbr_records WHERE UPPER(cn)=:c "
        "AND (code IS NULL OR UPPER(code) <> 'CONTINUE') "
        "ORDER BY date DESC, id DESC LIMIT :lim"),
        {"c": unit, "lim": MAX_DAILY})).mappings().all()
    daily = [{
        "date": _dmy(r["date"]),
        "cn": r["cn"] or unit,
        "section": r["section"] or "",
        "trouble": r["trouble"] or "",
        "hmStart": r["hm_start"] or "",
        "loc": r["loc"] or "",
        "startTime": r["start_time"] or r["start_breakdown"] or "",
        "finishTime": r["finish_time"] or "",
        "total": r["total"] or "",
        "action": r["action"] or "",
        "mechanic": r["mechanic"] or "",
        "mechanic2": r["gl"] or "",
    } for r in reversed(dbr_rows)]

    # 10 oil terakhir per component (tabel Technical Data Analyst) + kondisi terbaru.
    # Bila query ini gagal, payload lain tetap dikirim (tabel kosong) supaya halaman
    # tidak blank; frontend menyusun tabel dari /v1/results sebagai fallback.
    try:
        oil_rows = (await db.execute(text(
            "SELECT * FROM ("
            " SELECT unit_id, lab_no::text AS lab_no, sample_date, date_taken, "
            " ROUND(EXTRACT(EPOCH FROM (date_taken - sample_date)) / 86400, 1) AS lead_time, "
            " oil_weight, unit_time, unit_time_oils, "
            " visc, fuel, soot, oxi, nitr, water, tbn, si, fe, cu, al, cr, pb, na, "
            " grade_visc, grade_fuel, grade_soot, grade_oxi, grade_nitr, grade_water, grade_tbn, "
            " grade_si, grade_fe, grade_cu, grade_al, grade_cr, grade_pb, grade_na, "
            " \"condition\", english_description, "
            " ROW_NUMBER() OVER (PARTITION BY unit_id "
            "   ORDER BY sample_date DESC NULLS LAST, lab_no DESC) AS rn "
            " FROM oil_lab_result WHERE UPPER(TRIM(vesselid))=:c"
            ") t WHERE rn <= :lim ORDER BY unit_id, rn"),
            {"c": unit, "lim": MAX_OIL})).mappings().all()
    except Exception as exc:  # noqa: BLE001
        log.warning("fui/generate: query oil %s gagal: %s", unit, exc)
        await db.rollback()
        oil_rows = []

    tables: dict[str, dict] = {}
    latest = []
    for r in oil_rows:
        key = r["unit_id"] or "-"
        t = tables.get(key)
        if t is None:
            t = {"unit": key, "condition": r["condition"] or "", "rows": []}
            tables[key] = t
        if r["rn"] == 1:
            latest.append(r)
        row = {
            "labNo": r["lab_no"] or "",
            "sample": _dmy(r["sample_date"]),
            "taken": _dmy(r["date_taken"]),
            "leadTime": _num(r["lead_time"]),
            "oil": r["oil_weight"] or "",
            "hm": _num(r["unit_time"]),
            "hmOil": _num(r["unit_time_oils"]),
            "grades": {k: r[f"grade_{k}"] for k in OIL_PARAMS},
            "condition": r["condition"] or "",
        }
        for k in OIL_PARAMS:
            row[k] = _num(r[k])
        t["rows"].append(row)
    oil_tables = list(tables.values())
    oils = latest

    labs = [r["lab_no"] for r in oils if r["lab_no"]]
    sugg: dict[str, str] = {}
    if labs:
        for r in (await db.execute(text(
                "SELECT DISTINCT ON (lab_no) lab_no::text AS lab_no, suggestion "
                "FROM followup_suggests WHERE lab_no::text = ANY(:labs) "
                "ORDER BY lab_no, created_at DESC"), {"labs": labs})).mappings().all():
            sugg[r["lab_no"]] = (r["suggestion"] or "").strip()

    follow_rows = []
    for i, r in enumerate([x for x in oils
                           if (x["condition"] or "").upper() != "NORMAL"], 1):
        if len(follow_rows) >= MAX_FOLLOWUP:
            break
        cause = f"{i}. {r['unit_id'] or 'Component'}: {r['condition'] or 'ABNORMAL'}"
        desc = (r["english_description"] or "").strip()
        if desc and desc.upper() != (r["condition"] or "").upper():
            cause += f" - {desc}"
        s = sugg.get(r["lab_no"] or "", "")
        follow_rows.append({
            "cause": cause,
            "alternativeAction": f"{i}. {s}" if s else
            f"{i}. Lakukan service sesuai dengan instruksi Checklist",
            "actionTaken": f"{i}. Yes / No ( Action ) : ...",
        })
    if not follow_rows:
        follow_rows.append({
            "cause": "1. Normal Condition",
            "alternativeAction": "1. Lakukan service sesuai dengan instruksi Checklist",
            "actionTaken": "1. Yes / No ( Action ) : ...",
        })

    # Narasi ringkas untuk blok "Technical Data Analyst".
    lines = [f"Unit {unit} - {eq.get('unit_type') or eq.get('unit_model') or '-'}",
             f"Kategori: {eq.get('category') or '-'} | "
             f"Engine: {' '.join(x for x in (eq.get('engine_merk'), eq.get('engine_model')) if x) or '-'}",
             f"SMR: {smr or '-'} HM"]
    if oils:
        lines.append("Status oil analysis terakhir:")
        for r in oils:
            hm = _hm(r["unit_time"])
            desc = f" ({r['english_description']})" if r["english_description"] else ""
            hm_part = f" @ {hm} HM" if hm else ""
            lines.append(f"- {r['unit_id'] or '-'}: {r['condition'] or '-'}{desc}{hm_part}")
    abnormal = [x for x in oils if (x["condition"] or "").upper() != "NORMAL"]
    lines.append("Rekomendasi: " + (
        "lakukan tindak lanjut pada component dengan kondisi tidak normal "
        "sesuai saran pada tabel di bawah."
        if abnormal else "tidak ada temuan oil analysis yang perlu ditindaklanjuti."))

    model = (eq.get("unit_model") or eq.get("unit_type") or "").strip()
    site = _site(eq)
    today = date.today()
    report_no = "/".join(("001", "FUI", model or "-", site or "-",
                          ROMAN[today.month - 1], str(today.year)))

    return {
        "company": {
            "name": "PT PAMAPERSADA NUSANTARA",
            "tagline": "MINING AND EARTHMOVING CONTRACTOR",
            "logo": "/fui/logo-pap.png",
        },
        "document": {"title": "Follow-Up Instruction", "unitCode": "PAP"},
        "report": {
            "no": report_no,
            "date": f"{today.day} {MONTHS_ID[today.month - 1]} {today.year % 100:02d}",
            "site": site,
            "page": "1 OF 1",
        },
        "machine": {
            "code": unit,
            "codeDup": unit,
            "model": model,
            "serialNo": eq.get("cn_serial_no") or "",
            "lifetimeOfEngine": lifetime,
            "smr": smr,
        },
        "sections": {
            "technicalDataAnalyst": "Technical Data Analyst",
            "dailyBreakdown": "DAILY BREAKDOWN",
            "alternativeActionFromCause": "Alternative Action from Cause",
            "actionTakenByMechanics": "Action Taken by Mechanics",
        },
        "labels": {"unitCode": "PAP"},
        "technicalDataAnalyst": {"image": "", "text": "\n".join(lines)},
        "oilTables": oil_tables,
        "dailyBreakdown": daily,
        "followUpRows": follow_rows,
        "signOff": {"actionDate": "", "hmUnit": "", "mechanic": "", "signatureUrl": ""},
        "found": bool(eq),
        "source": {
            "unit": unit,
            "dbr_rows": len(daily),
            "oil_rows": len(oils),
            "oil_tables": len(oil_tables),
            "suggest_rows": len(sugg),
        },
    }

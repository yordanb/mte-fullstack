# Handoff — Aplikasi Flutter Android (MTE Data Center)

Dokumen untuk sesi/tab paralel yang mengerjakan aplikasi mobile Android.
Backend dan web sudah jadi dan stabil — mobile cukup menjadi **klien API yang sama**.
Repo: `mte-fullstack`, branch `main`.

## 1. Gambaran

- **Backend**: FastAPI + PostgreSQL 16. Semua logika (auth, validasi, agregasi) di server.
- **Web**: React+Vite+Tailwind (referensi tampilan & perilaku — tiru alurnya).
- **Mobile (yang dibangun)**: Flutter Android, konsumsi API di bawah via JSON + Bearer token.

## 2. Menjalankan backend lokal (untuk dev mobile)

```bash
cp .env.example .env   # isi password & secret
docker compose up -d --build
# API:   http://localhost:8802  (docs interaktif: /docs)
# Web:   http://localhost:8803  (pembanding tampilan)
# DB:    localhost:5446
```

Dari emulator Android, `localhost` = emulator itu sendiri → pakai
`http://10.0.2.2:8802`. Dari HP fisik, pakai IP LAN laptop + pastikan API bisa
diakses (jangan hardcode IP VPS produksi di build debug).

Akun awal: `admin` (dibuat otomatis dari `ADMIN_USERNAME`/`ADMIN_PASSWORD` di `.env`).

## 3. Auth

| Endpoint | Body | Respons |
|---|---|---|
| `POST /v1/auth/login` | `{username, password}` | `{access_token, refresh_token, role, username}` |
| `POST /v1/auth/refresh` | `{refresh_token}` | `{access_token}` |
| `GET /v1/users/me` | header Bearer | `{username, role, avatar_url, permissions}` |

- Semua request lain: header `Authorization: Bearer <access_token>`.
- Token akses hidup **60 menit** (`JWT_EXP_MIN`); refresh token 7 hari.
  Web tidak memakai refresh — mobile **disarankan pakai**: saat 401, coba refresh
  sekali, kalau gagal → lempar ke login.
- Saat 401 final → hapus token tersimpan → halaman login.
- Role: `admin`, `inputer`, `viewer`.
  - Baca (GET): semua role boleh (kecuali endpoint `/v1/admin/*` khusus admin).
  - Tulis (POST/PATCH/PUT/DELETE): `inputer` + `admin`. `viewer` read-only.
  - Backend mengembalikan **403** bila role tak cukup, **404** bila data tak ada,
    **400/409** untuk validasi (`{detail: "pesan"}`).

## 4. Izin per menu (`permissions` dari `/v1/users/me`)

```json
{ "dashboard": {"view":true,"add":false,"edit":false,"delete":false}, ... }
```

Menu: `dashboard, dbr, performance, activity, equipment, fui, sugfui, fureport,
timeline, import`. `admin` selalu penuh. Sembunyikan menu/tombol
tanpa izin (backend tetap menegakkan via 403).

## 5. Kontrak endpoint

Base path di bawah prefix `/v1`. Pagination: `{total, page, page_size, data: [...]}`.
Tanggal kirim sebagai `YYYY-MM-DD`; CN selalu **UPPERCASE**.

**Oil lab** (116 kolom, kunci `lab_no` teks):
- `GET /results/latest-per-unit?limit=&prefix=&condition=` — 1 baris terbaru per
  (vesselid, unit_id). Dipakai dashboard. `prefix` = 2 huruf (TL/GS/WP),
  `condition` cth `CRITICAL`.
- `GET /results?vesselid=&unit_id=&limit=&before=` — 20 terbaru per vessel (limit ≤100).
- `GET /results/units?vesselid=` → `{data: [unit_id...]}` (daftar component 1 vessel).
- `GET /results/{lab_no}` — detail 1 baris full-column.

**Import Excel oli**:
- `POST /imports?dry_run=true|false` (multipart `file`) → dry-run: `{total, ok, fail,
  errors[50], preview}`; commit (202): `{import_id, status: PROCESSING}`.
- `GET /imports/{import_id}` → `{status, total_rows, processed_rows, ok_rows,
  fail_rows}` — polling tiap 2 detik untuk progress bar (2 tahap: baca lalu simpan).
- `GET /imports/latest` → upload **oli** terakhir (DBR dikecualikan) untuk label last update.

**DBR breakdown** (kunci unik `date+cn+start_breakdown`):
- `POST /dbr/imports` (multipart, 202, pola sama seperti import oli).
- `GET /dbr/records?date_from&date_to&cn&prefix&code&page` — default 30 hari terakhir;
  `code=__EMPTY__` = baris Code kosong; `exclude_continue=true` buang carry-over.
- `GET /dbr/codes` → `{data: [...]}` dropdown.
- `GET /dbr/stats?date_from&date_to&granularity=day|week|month&prefix&code&exclude_continue=true`
  → `{granularity, excluded_continue, series:[{period, prefix, n}], top_trouble,
  top_section, top_code, top_cn:[{k,v}], summary:{total, units, days, empty_code}}`.
  Default 90 hari, mingguan. Frekuensi = **hitung baris** (dengan CONTINUE = hari
  downtime; tanpa CONTINUE = kejadian breakdown).

**Equipment** (330 unit, PK `cn`, kategori `BIGWHEEL/LIGHTING/MOBILE/PUMPING`):
- `GET /equipment?search&category&prefix&aktif&page` (aktif=true/false).
- `GET /equipment/{cn}` (404 bila tak ada) • `POST /equipment` (409 bila CN ada) •
  `PATCH /equipment/{cn}` (parsial; tanggal/angka string diterima, diparse server).

**FUI / Follow-up** (read-only semua role; tulis inputer+admin):
- `GET /fui/suggestions?category=` → unit aktif yang sample terakhirnya non-NORMAL
  + masing-masing 3 oil terakhir (maks 600 baris).
- `POST /fui/suggests {lab_no, suggestion, pic?}` → 201 `{id}` (riwayat banyak per lab).
- `GET /fui/suggests?lab_no=` → riwayat 1 sample.
- `GET /fui/suggest-report?category&search&has_suggest&page` → oil terakhir
  non-NORMAL per unit + `suggest_count` + suggest terbaru.
- `GET /fui/report.pdf?cn=` dan `GET /fui/pama.pdf?cn=` → file PDF (header Bearer,
  atau unduh via blob). **Catatan: tombol export disembunyikan di web karena
  hasilnya belum sesuai — endpoint tetap hidup, jangan jadikan fitur utama mobile.**

**Activity + foto** (kalender):
- `GET /activities/month?year&month` → `{counts: {"YYYY-MM-DD": n}}` (dot kalender).
- `GET /activities?date=` → list + `photos` (jumlah) + `cover_id`.
- `GET /activities/recap?year&month&crew&category` → rekap sebulan (maks 500).
- `GET /activities/{id}` → detail + `photos:[{id, orig_name, ...}]`.
- `POST /activities` (multipart: `date,title,description?,category?,crew(wajib),cn?,hm?,files[]`)
  → 201. CN divalidasi ke master equipment (400 bila tak ada).
- `PATCH /activities/{id}` (JSON parsial; tanggal string `YYYY-MM-DD` OK).
- `DELETE /activities/{id}` (file ikut terhapus).
- `POST /activities/{id}/photos` (multipart `files[]`, **khusus admin**).
- `DELETE /activities/{id}/photos/{pid}`.
- `GET /activities/{id}/photos/{pid}` → file gambar. **`<img>`/Image.network tak bisa
  kirim header → endpoint ini juga terima `?token=<access_token>`**. Pola URL:
  `/api/v1/activities/{aid}/photos/{pid}?token=...` (web pakai base `/api` karena
  reverse-proxy; mobile langsung ke host API tanpa `/api` — sesuaikan base URL).

**User / admin** (khusus `admin`, kecuali tercatat lain):
- `GET /v1/users/me`, `PATCH /v1/users/password {old_password, new_password}`,
  `POST /v1/users/avatar` (multipart image ≤5MB), `GET /v1/users/avatar/{username}`
  (mendukung `?token=`, 404 bila belum ada foto → tampilkan inisial),
  `GET /v1/users/notifications` → `{imports[5], activities[5]}`.
- `GET/POST /v1/admin/users`, `PATCH/DELETE /v1/admin/users/{username}`
  (proteksi: tak bisa hapus diri sendiri / kehabisan admin).
- `GET/PUT /v1/admin/permissions` (baris admin terkunci).
- `GET /v1/admin/audit?date_from&date_to&username&path&page` → log
  (waktu, user, role, method, path, status, IP, user-agent).

## 6. Aturan bisnis yang wajib ditiru

- **CONTINUE**: 40,8% baris DBR adalah carry-over (`ACTION=CONTINUE`). Frekuensi
  kejadian = kecualikan CONTINUE; hari downtime = sertakan. Jangan campur tanpa label.
- **Singkatan Unit Id** (tampilan dashboard oli saja, DB mentah):
  FINAL DRIVE LEFT/RIGHT→FD LH/RH (+varian FRONT/REAR/CENTER→FR/RR/CTR),
  FINAL DRIVE→FD, DIFFERENTIAL(+CENTER/FRONT/REAR)→DIFF(+CTR/FR/RR),
  TRANSMISSION→TM, TANDEM LEFT/RIGHT→TDM LH/RH, HYDRAULIC→HYD.
- **Format tanggal tampil**: `12 Jul 26` (DBR), `dd/mm/yyyy hh:mm` (log).
  Input/filter tanggal selalu `YYYY-MM-DD` dan **zona lokal perangkat**
  (jangan `toISOString`/UTC — pernah off-by-one).
- **Desimal Indonesia** di Excel oli (`4,9`), `ND`/`-` → NULL.
- **Duplikat DBR** di-upsert via `(date, cn, start_breakdown)`.
- **GS256** ganda (lighting vs pumping) — versi pumping yang dipakai.
- **Auto-logout web saat idle: admin 60 menit, lainnya 45 menit** (timer reset tiap
  aktivitas; 401 dari server juga melempar ke login) — mobile tiru sesuai kebutuhan.
- **Foto tanpa batas jumlah** (streaming upload + progress bar + cegah double-submit);
  avatar dibatasi 5MB.
- **`mv_latest_status`** di-refresh tiap commit import oli (sumber report follow-up).

## 7. Checklist parity fitur (acuan: menu web)

Dashboard oli (latest per unit + cari + filter Critical + last update) • DBR tabel +
filter + sembunyikan CONTINUE • Performance (grafik + Pareto, pakai chart lib
Flutter) • Equipment (cari/filter/sort/tambah/ubah/detail) • FUI dossier per CN •
Suggestion FUI • Report Follow Up + Suggest • Activity kalender + rekap + foto •
Update Data (upload oli/DBR + progress) • Users + izin (admin) • Audit Log (admin) •
profil (avatar + ganti password) + dark mode + notifikasi.

## 8. Perintah & alur kerja paralel

> **Catatan (2026-11-04)**: teks asli bagian ini terpotong literal
> (`...[truncated 615 chars]`) sejak commit `145442e` dan tidak pernah
> masuk repo. Isi di bawah **direkonstruksi** dari kebiasaan repo —
> koreksi bila ada aturan lama yang belum tercakup.

- Kerja di branch turun dari `main` (pola `mobile/<topik>` /
  `web/<topik>` / `chore/<topik>`; mis. `mobile/safety-bomak-r1bi`,
  `web/activity-timeline`) — jangan commit langsung ke `main`.
- Setelah selesai & merge ke `main`, tandai di §9 dokumen ini dengan
  "(sudah merge ke main)" (pola commit `docs: tandai ...`).
- **Migrasi DB**: buat file `infra/db/V<n>__nama.sql`; cek dulu nomor
  di folder — pernah bentrok (V18: projects vs timeline). Penerapan di
  VPS manual, tanpa migration runner.
- **Verifikasi wajib sebelum menyatakan selesai**: mobile `flutter
  analyze` + `flutter test` (+ APK terbuild); web `npx tsc --noEmit` +
  `vite build`.
- **Perintah cepat**: backend+web lokal `docker compose up -d --build`
  (§2); mobile `flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8802`.
- Jangan commit file kerja non-kode (mis. `data-manpower/*`, hasil
  build); deploy VPS (pull + migrasi + rebuild container) dijalankan
  manual oleh user — jangan asumsikan akses SSH.

## 9. Progress mobile Flutter (MTE Data Center)

- **M1 SELESAI (2026-10-08)**: project `apps/mobile` (`id.mibt/mte_data_center`).
  Login + refresh-once-401 + guard route + dashboard oli (latest per unit,
  cari vessel, filter Critical TL/GS/WP, last update) + dark mode + logout.
  `flutter analyze` bersih, `flutter test` lolos, APK debug terbuild.
- **Keputusan yang mengikat sesi paralel**:
  - Default `baseUrl = https://mte2.mibt.my.id/api` (`app_config.dart:7`).
    Dev lokal/emulator wajib override:
    `--dart-define=API_BASE_URL=http://10.0.2.2:8802`.
    `/api` wajib di produksi (nginx strip prefix, pola web); langsung
    `http://host:8802` tanpa `/api` hanya untuk dev langsung-ke-API.
  - `minSdk = 23` (`android/app/build.gradle.kts`) — syarat
    `flutter_secure_storage` v10.
  - Kunci storage: `mte_access/mte_refresh/mte_role/mte_username/mte_perm/mte_theme`.
  - `crit` dashboard = `condition != NORMAL` (WARNING ikut, sama seperti web).
- **M2 SELESAI (2026-10-08, Activity)**: kalender bulanan (dot jumlah,
  minggu mulai Senin) + list harian + tab rekap + filter crew/kategori +
  detail + foto (`?token=`, tap = pratinjau) + tambah/ubah/hapus aktivitas +
  tambah/hapus foto. Upload multipart `files[]` + progress bar + cegah
  double-submit; tambah-foto saat ubah khusus admin; gating tombol
  `activity.add/edit/delete`. Crew `Pumping/Lighting/Mobile/Grader/PCH`,
  kategori `Proker/FUI/USM/SCM` (bebas ketik). `analyze` bersih, 6 test
  lolos, APK debug terbuild.
- **M3 SELESAI (2026-10-08, DBR)**: tabel 11 kolom + filter tanggal/CN/code
  (dropdown `GET /dbr/codes` + `__EMPTY__` = Code kosong) + sembunyikan
  CONTINUE client-side (tidak dikirim ke server, sama seperti web) +
  paginasi server page_size 20 + tanggal tampil `fmtDdbr`. Default 30 hari
  terakhir. `analyze` bersih, 8 test lolos, APK debug terbuild.
- **M4 SELESAI (2026-10-08, Performance)**: kartu ringkasan (total, unit,
  hari, rata-rata) + grafik frekuensi stacked-bar per prefix top 6 +
  Lainnya + tooltip total (fl_chart, ganti ApexCharts) + 4 Pareto
  (Trouble/Section/Code/CN) + filter tanggal/granularitas/prefix/code +
  Kecualikan CONTINUE default true + label jumlah baris dikecualikan.
  Default 90 hari mingguan. `fl_chart` dipatok **0.69.2** (1.1.0 tidak
  kompatibel dengan Flutter 3.32.5). `analyze` bersih, 12 test lolos,
  APK debug terbuild.
- **M5 SELESAI (2026-10-08, Equipment)**: cari CN/type (uppercase) +
  filter kategori/aktif + sort header server (tanda panah, default cn asc) +
  tambah unit (CN + kategori wajib, 409 bila duplikat) + ubah 11 field +
  aktif + detail penuh (18 field + Komponen/Serial specs) + paginasi 20 +
  baris nonaktif redup. Tombol tambah/ubah gated `equipment.add/edit`.
  `analyze` bersih, 15 test lolos, APK debug terbuild.
- **Fix backend import (2026-10-08, di luar milestone mobile)**: header
  Excel kini di-strip + validasi fail-fast 400 (`Header hilang`/`Sheet
  tidak ditemukan) di `dbr.py`/`imports.py` — menutup kasus DBR
  `ok=0 fail=148` akibat header `DATE` tidak persis. Perlu
  `docker compose up -d --build api` di VPS.
- **M6 SELESAI (2026-10-08, FUI)**: dossier per CN (info equipment +
  10 DBR USM tanpa CONTINUE server-side + 10 oil per component) + Suggestion
  (kategori default MOBILE, grup vessel/unit, tombol Suggest bila bukan
  viewer, form saran+PIC) + Report Follow Up (filter kategori/cari/status
  Sudah-Belum, badge, saran terakhir, Riwayat per lab, paginasi 20).
  Tabel oil bersama (sel merah bila grade bukan N). Export PDF diskip
  (disembunyikan di web). `analyze` bersih, 18 test lolos, APK terbuild.
- **M7 SELESAI (2026-10-08, Update Data + Users + Audit + Profil)**:
  Update Data 2 tile (oli Dry-run/Commit + DBR Upload, file_picker .xlsx,
  polling 2 dtk, dry-run tampil ok/fail + 10 error + preview, gate
  `import.view/add`); Users admin (tambah/ubah role+password/hapus +
  matriks izin inputer/viewer × 10 menu, tulis-butuh-lihat, refreshMe);
  Audit admin (filter 7 hari/username/path + badge status + paginasi);
  Profil (avatar ?token= + inisial fallback, ganti foto, ganti password);
  Notifikasi (5 import + 5 aktivitas, lonceng di AppBar).
  `file_picker` v11 API `FilePicker.pickFiles` (tanpa `.platform`).
  `analyze` bersih, 22 test lolos, APK terbuild.
- **SEMUA MILESTONE MOBILE SELESAI (M1–M7).** Sisa: uji E2E vs produksi +
  build release (keystore) bila diperlukan.
- **Mobile Safety Bomak+R1BI (2026-10-14, sudah merge ke main)**:
  halaman `/bomak` + menu drawer (gate `bomak.view`): switch Bomak/R1BI,
  navigasi bulan, filter section/risiko/cari, Sync (timeout 10 mnt,
  `bomak.add`), salin WA via clipboard (format persis web), tabel 13/10
  kolom + badge P1-P5/HIGH RISK + thumb Drive, cakupan per section,
  pengecualian 7 poin, paginasi 20. `permMenus` mobile jadi 12 aktual.
  `analyze` bersih, 28 test lolos, APK terbuild.
- **Dashboard parameter merah (2026-10-14, sudah merge ke main)**:
  kartu dashboard kini menampilkan parameter ber-grade bukan-N
  (nama + nilai, merah, ` - `-separated, urutan VISC..Na) di bawah info
  lab. `LabRow` diperluas dengan vals/grades dari 43 kolom API
  (sebelumnya tidak dibawa). `analyze` bersih, 29 test lolos, APK terbuild.
- **Koreksi kartu dashboard (2026-10-14, sudah merge ke main)**:
  nomor lab + tanggal analysis dihapus; hanya `Sample dd/MM/yyyy`.
- **Paritas web 14-16 Okt (2026-10-16, sudah merge ke main)**:
  role `mekanik` + 13 menu (`staging`), guard toggle izin (auto-uncheck
  write saat uncheck view), Activity `shift` field + toggle Shift 1/2
  (kategori Daily Check Dragflow), 3 kategori baru, tab DC Dragflow
  (6 pasang EX/WP × tanggal, HM S1 biru / S2 amber), hapus stat P6/FU
  kosong di Bomak. `analyze` bersih, 31 test, APK terbuild.
- **Minute of Meeting mobile (2026-10-17, branch mobile/mom)**:
  mobile screen untuk MoM — list meeting (filter Open/Closed +
  kategori), detail meeting + action items (checkbox toggle complete,
  badge priority/status, overdue indicator), form meeting + item
  (bottom sheet). `permMenus` 14 (`mom`), menu drawer "Meeting",
  route `/mom`. `analyze` bersih, 31 test, APK terbuild.
- **Catatan migrasi ganda V18**: `V18__projects.sql` (tab sebelah) vs
  `V18__timeline_menu.sql` (sesi ini) — urutan alfabet menaruh projects
  dulu; state akhir CHECK dari V19 mencakup semuanya. Jangan
  terapkan-ulang V18 timeline di VPS bila V19 sudah masuk (ALTER akan
  gagal bila baris project/bomak sudah ada).
- **Web Timeline Mingguan (2026-10-09, branch web/activity-timeline)**:
  menu baru `apps/web/src/pages/Timeline.tsx` — timeline Activity per
  rentang tanggal (maks 31 hari, default 7 hari terakhir) + filter crew/
  kategori, ringkasan (total, hari aktif, foto, hari tersibuk), mini grafik
  per hari, foto cover + expand foto per kegiatan, tombol Cetak/PDF.
  Izin ikut `activity.view`. `tsc` + `vite build` lolos.
  Revisi: infografis horizontal ala template (kapsul hari 7 warna di rel
  panah + kartu selang-seling atas/bawah + konektor lengkung + klik kartu
  lompat ke detail).
- **Izin menu vessel -> timeline (2026-10-09, branch chore/menu-permissions)**:
  `vessel` dihapus dari matriks, `timeline` ditambahkan (backend MENUS +
  migrasi V18 + web Users/Layout/App + mobile permMenus; alias vessel
  dihapus). Hak vessel lama diwariskan ke timeline via UPDATE. V18 harus
  diterapkan manual di VPS (tanpa migration runner).
- **Suggestion System mobile + web SS (2026-10-31, sudah merge ke main)**:
  fitur `ss` baru (`lib/src/features/ss/*`: api, models, providers, page)
  — KPI, target crew, trend (grafik), records, filter; route `/ss` +
  menu drawer "Suggestion System"; test regresi `ss_test.dart`. API
  `/v1/ss/*` digate `require_role("admin")` — praktis masih admin-only.
  Web: kartu SS 3 kolom ≥ md (768px) + tinggi grafik dipangkas ~25%.
  Gradle pindah JDK 21 (`android/gradle.properties`). Catatan: `ss`
  belum masuk `permMenus` mobile (matriks izin Users, masih 14 menu;
  backend `MENUS` sudah 29) — **sudah dibereskan 2026-11-04, lihat entri
  "Sinkron izin menu/role"**.
  `analyze` bersih, test lolos, APK terbuild.
- **Fix pasangan DC Dragflow EX339 (2026-10-31, sudah merge ke main)**:
  pair EX339 diubah WP1039 → WP1309 (mobile `activity_page.dart` + web
  `Pages.tsx`). `flutter analyze` + build web lolos.
- **Paritas web terbaru (per 2026-11-04, (1) & (2) sudah merge ke main;
  (3) menunggu modul Proker di mobile)**:
  (1) form Activity web — Kategori dropdown (tanpa ketik manual) + opsi
  "Replace Gland Packing", centang "DC Dragflow" di kanan Tanggal (auto
  kategori Daily Check Dragflow + Shift + crew Pumping) — commit
  `4934628`; (2) DBR Breakdown — tombol toggle "Pumping" di kanan
  checkbox "Sembunyikan CONTINUE" (C/N diawali WP, semua code; param
  `prefix=WP` sudah ada) — `ce41a49`; (3) tombol "Refresh HM" di web
  Proker, Proker Booster, Proker Injector, Proker Thermostat CAT
  (`Thermostat.tsx`) — `b04f818`. Normalisasi EGI Ewacs (V60/V61 +
  `EGI_FIX`) murni server-side — tidak perlu aksi mobile.
- **Paritas web Nov 2026 (2026-11-04, sudah merge ke main)**:
  - Activity form (web `4934628`): Kategori select-only — bawaan `ACT_CATS`
    + kategori dari data `GET /activities/filters` + opsi "Replace Gland
    Packing" + kategori lama saat ubah; crew juga select-only (crew lama
    ikut bila di luar daftar); checkbox "DC Dragflow" di samping Tanggal →
    auto kategori Daily Check Dragflow + crew Pumping + pilihan Shift
    muncul (batal = kategori kembali & shift direset); saat DC: CN dropdown
    6 pasangan EX-WP (nilai lama tampil "(data lama)"), kategori terkunci,
    validasi wajib CN + HM + Shift. `activityCrews`/`activityCats`/
    `dragflowPairs` pindah ke `activity_models.dart` (EX339-WP1309 kini
    satu sumber untuk form + tab DC Dragflow).
  - DBR Breakdown (web `ce41a49`): FilterChip "Pumping" — kirim
    `prefix=WP`, semua code (dropdown Code dikosongkan + nonaktif).
  - DBR + Dashboard (web `aaed7e8`): baris "Last update" upload DBR
    (`GET /imports/latest?sheet=DBR` — pastikan API `imports.py` terbaru
    sudah di-deploy di VPS, sebelum itu parameter `sheet` diabaikan),
    dashboard jadi "Last update: dd/mm/yyyy hh:mm oleh user" + judul & menu
    drawer "Dashboard Oil Lab" (web `aaed7e8`).
  - Info-level `flutter analyze` lama dirapikan (dangling doc comment
    `safety_models.dart`, guard `context.mounted` → `mounted` di Users).
  - `analyze` bersih, 41 test lolos (5 test baru), APK debug terbuild.
- **Sinkron izin menu/role mobile dengan backend (2026-11-04, sudah merge
  ke main)**: `user_models.dart` — `userRoles` 4 → 9
  (`admin, inputer, mekanik, viewer, planner, group leader, section head,
  adm te, adm lce`) + `permMenus` 14 → 29 persis urutan backend `MENUS`
  (users.py:15; tambah `riwayat, ppm, measurement, yazu, yazudc, ewacs,
  tarsupport, ss, ssab, proker, prokerbooster, prokerinjector,
  prokerthermo, manpower, manpowermanage` — catatan lama soal `ss` di
  entri SS 2026-10-31 kini beres). Baru: `permMatrixRoles` (8 role
  non-admin, mirror web Users.tsx:97) dan `menuLabel()` (label ramah baris
  matriks, web Users.tsx:110). `users_page.dart`: matriks izin memakai 8
  role itu + `menuLabel` (sebelumnya hanya inputer/mekanik/viewer).
  Hanya menyentuh halaman Users; dropdown Tambah/Ubah user otomatis
  ikut 9 role (default tetap inputer). `analyze` bersih, 42 test lolos
  (2 test lama diganti 3 test baru), APK debug terbuild.
- **Modul SS AB di mobile (2026-11-04, sudah merge ke main)**: paritas
  web `SsAb.tsx` (commit `db0c0a4`) — halaman baru
  `lib/src/features/ssab/*` (domain/api/providers/page) + route `/ssab`
  + menu drawer "SS AB" (gating `can('ssab','view')` seperti web).
  Isi: filter tahun (default tahun berjalan; opsi dari `years` API),
  6 kartu KPI (total, grade A/B + %, reward, manfaat, pencetus) ,
  kalender 12 bulan (jumlah A/B per bulan + reward, bulan berjalan
  disorot, bulan depan "–"), tabel Per Dept + bar proporsi, tabel
  Detail SS AB (client-side pagination 25/50/100/200, 500 baris
  terbaru) + tombol Export CSV `GET /v1/ss/ab/export`, dan tabel
  "Menunggu Penilaian oleh PM" (filter chips per manajemen, substring)
  + Export CSV `GET /v1/ss/ab/export-waiting`. Export CSV memakai
  `FilePicker.saveFile(bytes:)` (file_picker sudah ada — dialog SAF
  Android, tanpa dependensi baru); nama file mengikuti web
  (`ss_ab_{tahun}_{tgl}.csv`, `ss_waiting_pm_{tgl}.csv`). API gate
  `require_role("admin")` — praktis admin-only seperti web. `analyze`
  bersih, 50 test lolos (8 test baru `ssab_test.dart`), APK debug
  terbuild.
- **Modul Proker (2026-11-05, sudah merge ke main)**: paritas tampilan
  4 halaman web (Proker.tsx, ProkerBooster.tsx, ProkerInjector.tsx,
  Thermostat.tsx) — scope disepakati: **tampilan + Refresh HM saja**
  (tanpa form edit/tambah/hapus dan tanpa import XLSX di mobile).
  `lib/src/features/proker/*`: models/api/providers/widgets + 4 halaman
  (`proker_primer_page.dart` = GMC Pompa Primer, `proker_booster_page.dart`
  = Midlife Eng Booster, `proker_injector_page.dart` = Midlife Injector
  Primer, `proker_thermostat_page.dart` = Thermostat CAT) + route
  `/proker`, `/prokerbooster`, `/prokerinjector`, `/prokerthermo` + 4 menu
  drawer (urutan meniru web Layout.tsx:37-40, gating `can(key,'view')`
  seperti web). Tiap halaman: pengantar + KPI 2×2, filter (cari debounce
  400 ms / product / model [+ engine di primer] [+ chip "Hanya jatuh
  tempo" di booster/injector/thermostat]) + Reset, daftar unit kartu
  dengan paginasi server page_size 50 (‹ ›), detail bottom sheet 92%:
  primer = riwayat eksekusi + Δ HM kronologis + badge Midlife Eng;
  booster = OVH/Midlife terakhir + riwayat + Δ HM urut HM naik + badge
  remarks; injector = grid 12 posisi (PLAN/umur hijau-kuning-merah
  ambang 80%/100% interval) + riwayat per nomor penggantian "P{seq}";
  thermostat = detail dari baris terpilih (backend tanpa endpoint detail
  per unit, sama seperti web) — HM/deviasi/lifetime/modif 74°C (kosong =
  NOT YET) + radiator check (WR/ETA parts/ETA exec/suhu atas-bawah).
  Tombol **Refresh HM** di tiap halaman, gate `can(key,'add')` (backend
  `require_menu(...,"add")`, timeout 120 dtk), pesan snackbar persis web
  ("Refresh HM selesai: {updated} unit diperbarui · {unchanged} sudah
  terbaru · {not_found} tidak ditemukan di sumber data"); sukses ->
  invalidasi stats/filters/units/detail. Status/label paritas web: proker
  DONE=Selesai/PLAN=Rencana/LATE=Terlambat/MISSED=Terlewat; booster
  OVH/Midlife; injector DONE=Terpasang/PLAN=Rencana. `analyze` bersih,
  63 test lolos (13 test baru `proker_test.dart`), APK debug terbuild.
- **Sinkron fitur web terbaru (2026-11-06, sudah merge ke main)**:
  menyelaraskan seluruh perubahan web terbaru ke aplikasi mobile.
  - **Grup A — Timeline Mingguan + sumber "Last update"** (commit `b426d3f`):
    halaman `/timeline` (rentang maks 31 hari, default 7 hari, filter
    crew/kategori, ringkasan, grafik mini per hari, foto cover + expand,
    tombol Cetak/PDF diabaikan sesuai web); "Last update" dashboard kini
    dari `updated_at`/`updated_by` `/v1/results/latest-per-unit` dan DBR
    dari `/v1/dbr/records` (bukan lagi `/v1/imports/latest`).
  - **Grup B — Hourmeter, Yazu P2H, Yazu Daily Check, Ewacs, placeholder**
    (commit `09d2d81`): `hourmeter` (upload XLSX + rekap bulanan),
    `yazu`/`yazudc` (satu `YazuPageBase` dipakai bersama, beda prefix +
    gate menu), `ewacs` (grafik Apex web diganti visual CustomPaint),
    halaman placeholder web (PPM/Measurement/TAR Support) ditiru sebagai
    halaman placeholder khusus. 16 file, 7 test baru.
  - **Modul Riwayat (issue tracking)**: paritas web `Riwayat.tsx` — daftar
    issue (tab status/kategori/kartu) + detail (timeline progress, parts,
    foto evidence) + form buat/edit + upload/hapus evidence; route
    `/riwayat` + `/riwayat/:id`; 14 test (`riwayat_test.dart`).
  - **Modul Project Management**: paritas web `Project.tsx` — daftar
    (filter cari/status, kartu progress, paging 20) + detail bottom sheet
    (timeline tahapan, kartu tahap, update progress + foto eviden) + form
    project/tahap/update (multipart + progress upload) + hapus bertingkat;
    route `/project`; 9 test (`project_test.dart`).
  - **Modul Manpower Inovasi + Manpower (pengelompokan)**: paritas web
    `Manpower.tsx` + `ManpowerGroup.tsx` — KPI grid, tren batang (ganti
    ApexCharts), rincian per dept/section/crew, tabel data, isi otomatis
    dari jabatan, edit inline per NRP, aksi massal; route `/manpower` +
    `/manpowermanage`; 10 test (`manpower_test.dart`).
  - **Modul Staging Pump (versi sederhana)**: paritas web `Staging.tsx`
    tanpa drag-drop dnd-kit — navigasi periode, tampilan kartu (untaian
    pump Primer → Booster berwarna) + tabel, tambah grup (format cepat +
    validasi CN ke master equipment PUMPING), ubah/hapus grup, tambah/hapus
    pump, **pindah pump via dialog** (pilih grup tujuan + posisi), copy
    konfigurasi dari bulan lain, panel riwayat perubahan; route `/staging`
    + menu drawer, gate `staging.view/edit` (role inputer/admin untuk
    mutasi). 18 test (`staging_test.dart`) — menutup bug off-by-one
    `stagingShiftPeriod` yang ditemukan saat uji.
  - Dengan ini **seluruh menu web sudah ada di mobile** (gap menu kosong).
    `flutter analyze lib` bersih, **131 test lolos**, APK debug terbuild.
- **Rename modul Yazu → Yazu Lighting (2026-11-07, sudah merge ke main,
  branch `mobile/yazu-lighting-rename`, commit `ad2efe7`; merge `41d50a6`)**: rename menyeluruh
  sesuai permintaan — tabel DB, key menu matriks izin, label menu, judul
  halaman, dan path API; backend + web + mobile diubah bersamaan.
  - **DB** `infra/db/V63__yazu_lighting_rename.sql`: `yazu`→`yazu_lighting`,
    `yazu_sync_log`→`yazu_lighting_sync_log`, `yazu_dc`→`yazu_dc_lighting`,
    `yazu_dc_sync_log`→`yazu_dc_lighting_sync_log`; CHECK
    `role_permissions_menu_check` `'yazu','yazudc'`→`'*_lighting'` + migrasi
    baris izin existing + jaring pengaman admin. **Perlu diterapkan manual di
    VPS.**
  - **Backend**: prefix `/v1/yazu`→`/v1/yazu-lighting`, `/v1/yazu-dc`→
    `/v1/yazu-dc-lighting`; `require_menu`/SQL/tag/log `*_lighting`;
    `users.py` MENUS, `hm_sync.py` (baca `yazu_dc_lighting`), `main.py`
    label scheduler, docstring refresh HM proker/booster/injector/thermostat.
    Nama konfigurasi internal (`yazu_sheet_id`, dst.) dan nama modul Python
    dibiarkan (internal, tidak terlihat user).
  - **Web**: `client.ts` path baru; `Layout.tsx` key+label "Yazu Lighting
    P2H"/"Yazu Lighting Daily Check"; `App.tsx` key; `Yazu.tsx`/
    `YazuDailyCheck.tsx` `can()` + komentar; `Users.tsx` MENUS+label; tooltip
    Refresh HM di 4 halaman Proker.
  - **Mobile**: `yazu_page.dart` judul/menuKey/prefix + cek `_isDc`;
    `app_scaffold.dart` label+key menu (path route tetap `/yazu`,`/yazudc`);
    `user_models.dart` `permMenus` + `menuLabel`; test `m7_test.dart`
    disesuaikan. `flutter analyze lib` bersih, **131 test lolos**, `tsc` web
    bersih, modul Python compile OK, APK debug terbuild.
- **Modul Yazu Pumping P2H (2026-11-07, sudah merge ke main, branch
  `mobile/yazu-pumping-p2h`, commit `d58136d`; merge `a17fb24`)**:
  halaman baru grup **Operasional** menu **"Yazu Pumping P2H"** — checklist
  inspeksi unit pompa dari satu Google Sheets
  (`1QhRDCBnimoD4GserO9X-DB2cR4IvPafEG-gBxYsLsRI`) dengan **3 kategori tab:
  Primer / MHP / Booster** (gid `1513255410` / `138785798` / `754306640`).
  Tampilan paritas Yazu Lighting P2H: pivot HM bulanan + anomali + 1 tombol
  **Sync Manual** (menarik ketiga tab sekaligus) + filter bulan/tahun.
  - **DB** `infra/db/V64__yazu_pumping.sql`: satu tabel `yazu_pumping` +
    kolom `kategori` ('primer'|'mhp'|'booster'), UNIQUE (kategori,waktu,id_unit);
    `yazu_pumping_sync_log`; menu `yazupumping` (salin izin dari `yazu_lighting`).
  - **Backend** `app/api/v1/yazu_pumping.py` prefix `/v1/yazu-pumping`
    (`sync`/`stats`/`units`/`pivot?kategori=`/`raw`). Parsing **berdasarkan nama
    header** (bukan index) karena kolom antar tab beda tipis: primer (Level Oli
    Vacuum), mhp (Level Oli Transmisi, Fungsi AC), booster (Fungsi Panel Motor
    355KW). `main.py` scheduler 06:00/18:00 ikut menarik pumping; `users.py`
    MENUS + `config.py` (sheet id + 3 gid).
  - **Web** `pages/YazuPumping.tsx` (tab kategori + pivot + anomali, reuse
    helper Yazu.tsx) + `client.ts` (5 fungsi) + `Layout.tsx`/`App.tsx`/
    `Users.tsx` (menu key `yazupumping`, label "Yazu Pumping P2H", ikon pompa).
  - **Mobile** `features/yazu/presentation/yazu_pumping_page.dart` (tab +
    pivot + anomali; reuse `yazu_models.dart` & `yazuComputeDeltas`); `YazuApi`
    dapat param `kategori` + `yazuPumpingApiProvider`; provider
    `yazuPumpingKategori`/`Month`/`Pivot`/`Stats`; route `/yazupumping`;
    `app_scaffold.dart` + `user_models.dart` (`permMenus` jadi 30 + `menuLabel`).
  - Verifikasi: `flutter analyze lib` bersih, **131 test lolos**, `tsc` +
    `vite build` web lolos, modul Python compile OK + parser diuji langsung ke
    3 CSV (semua header ter mapping), APK debug terbuild.
  - **Perbaikan sync (2026-11-08, branch `fix/yazu-pumping-sync-missing-cols`)**:
    `parse_rows` kini mengisi **semua** kolom `DATA_COLS` (default None) sebelum
    menimpa dari header. Sebelumnya baris hanya berisi kolom yang ada di header,
    sehingga tab yang tidak punya kolom tertentu (mis. `Backlog` di tab Primer
    sheet baru) memicu `InvalidRequestError: A value is required for bind
    parameter 'backlog'` saat INSERT executemany → seluruh transaksi rollback
    (tabel `yazu_pumping` kosong). Ketiga CSV sheet baru diverifikasi: key
    lengkap, Primer 3 baris ter-parse.
  - **Link sumber baru (2026-11-08)**: spreadsheet
    `1H9Hr36a4UVCHRkE799AyaCrsfDfNFYYZwYLev1wIgpI`, gid primer `1718277338`,
    mhp `40942257`, booster `1548923775` (di `core/config.py`).
- **Modul Proker GMC Panel Booster (2026-11-07, branch
  `mobile/proker-panel-booster`)**:
  halaman baru grup **Technical Expert** menu **"Proker GMC Panel Booster"**
  (2.000 jam) — program kerja dari file Excel
  `proker gmc panel booster.xlsx`, sheet `07. GMC PANEL` (matriks 51 unit x N
  periode, tiap periode 3 kolom `HM | DATE | MEKANIK`). **Sama formatnya dengan
  Proker GMC Pompa Primer**, tetapi TIDAK difilter engine CAT: semua unit
  (WARMAN / MULTIFLO / KOMATSU, dst) ditampilkan; ada **Import Excel** + tombol
  **Refresh HM** (web), mobile tampilan + Refresh HM.
  - **DB** `infra/db/V65__proker_panel_booster.sql`: tabel `proker_panel_unit`
    + `proker_panel_execution` (UNIQUE (cn, period)) + indeks + trigger
    `set_updated_at` + menu `prokerpanel` (CHECK constraint diperbarui, izin
    disalin dari menu `proker`).
  - **Catatan label periode**: di file sumber grup periode terakhir muncul DUA
    KALI dengan label identik "2026 - Pertama"; import menormalkan label
    berulang dalam satu tahun dengan menaikkan urutan (Pertama → Kedua), jadi
    grup terakhir tersimpan sebagai "2026 - Kedua" agar kunci (cn, period)
    unik. `hm_now` diturunkan dari HM pada grup periode terakhir yang terisi.
  - **Backend** `app/api/v1/proker_panel.py` prefix `/v1/proker-panel`
    (`import`/`import/{id}`/`refresh-hm`/`filters`/`stats`/`units`/
    `units/{cn}`/create+update/delete execution). `main.py` daftarkan router;
    `users.py` MENUS + `hm_sync.py` TABLES (`proker_panel_unit`).
  - **Web** `pages/ProkerPanel.tsx` (klon Proker.tsx tanpa filter/kolom engine)
    + `client.ts` (9 fungsi + tipe) + `Layout.tsx`/`App.tsx`/`Users.tsx`
    (menu key `prokerpanel`, label "Proker GMC Panel Booster", ikon panel).
  - **Mobile** `features/proker/presentation/proker_panel_page.dart` (klon
    proker_primer_page.dart tanpa filter engine; reuse model & widget Proker);
    `ProkerApi` dapat 5 method `panel*`; provider
    `panelFilter`/`panelStats`/`panelFilters`/`panelUnits`/`panelDetail` +
    `invalidatePanelData`; route `/prokerpanel`; `app_scaffold.dart` +
    `user_models.dart` (`permMenus` jadi 31 + `menuLabel`).
  - Verifikasi: `flutter analyze lib` bersih, **131 test lolos** (m7_test
    judul/menjadi 31), `tsc` + `vite build` web lolos, modul Python compile OK
    + parser diuji langsung ke file Excel (51 unit, 163 eksekusi, label
    duplikat → "2026 - Kedua", tanpa duplikat (cn,period)), APK debug terbuild.
- **Hourmeter: tab "Input Cepat HM" (2026-11-07, branch
  `web/hourmeter-quick-input`, web saja)**: halaman **Hourmeter** kini punya 2
  tab — **Grid HM** (seperti sebelumnya) dan **Input Cepat HM**: tempel teks
  satu baris per unit (`Wp1140 hm.2196`, `wp902 hm.11876`,
  `Wp491 hm.22531`), di-detect menjadi CN + HM (regex toleran
  spasi/titik/titik-dua, angka boleh ribuan ID), tanggal default **hari ini**
  dan bisa diubah lewat DatePicker sebelum disimpan.
  - **API** `app/api/v1/hourmeter.py` `POST /v1/hourmeter/quick-input`
    (izin `hourmeter/add`): body `{date, rows:[{cn,hm}]}` → upsert
    `hourmeter_daily` (period YYYY-MM, day = tanggal); bila CN belum punya
    baris `opening` di periode itu, dibuat otomatis dengan **opening = HM yang
    diinput** (Selisih mulai 0). CN yang tidak ada di master `equipment`
    tetap disimpan tetapi ditandai `warning` (tidak diblokir). Dicatat di
    `hourmeter_upload_log` (filename `input-cepat <tanggal>`).
  - **Web** `client.ts` (`parseHmLines` dipakai di halaman; tipe + fungsi
    `saveHourmeterQuick`) + `pages/Hourmeter.tsx` (tab bar, panel Input Cepat
    dengan pratinjau deteksi CN/HM + peringatan CN tak dikenal dari respons
    simpan).
  - Verifikasi: `tsc` + `vite build` web lolos, modul Python compile OK, regex
    parser diuji ke 10 baris contoh (semua ter-deteksi benar, mis.
    WP491 → HM 22531), `flutter analyze lib` tetap bersih (mobile tidak
    berubah).
- **Update Data: izin menu tersendiri (2026-11-08, branch
  `fix/update-data-permission`)**: halaman **Update Data** (menu `import`)
  kini menjadi gerbang izin tersendiri untuk SEMUA kartu uploadnya (Report Oli,
  DBR, Sugestion System, Manpower Inovasi) — tidak lagi bergantung pada role
  admin (SS) atau izin halaman `manpower` (Manpower Inovasi). Sebuah role bisa
  diberi izin upload di Update Data tanpa harus bisa membuka halaman SS/SS AB/
  Manpower.
  - **Root cause**: kartu SS di-hardcode `isAdmin()`, kartu Manpower Inovasi
    memakai `can('manpower','add')`; baris `manpower` non-admin all-FALSE
    karena V45 menyalin dari `ss` (V39 seed all-FALSE) dengan
    `ON CONFLICT DO NOTHING`, sehingga safety-net V45 tak pernah terpakai.
  - **Migrasi** `V66__update_data_perm.sql`: set izin menu `import` — admin
    penuh, `adm te` Lihat+Tambah+Ubah, role lain FALSE (bisa diubah via
    halaman Users). Pewarisan `ROLE_INHERITS` tetap berlaku di `require_menu`
    (bool_or role + base).
  - **Backend** gate upload diubah ke menu `import`: `POST /v1/imports`
    (`imports.py`), `POST /v1/dbr/imports` (`dbr.py`), `POST /v1/ss/import` +
    `GET /v1/ss/import/{id}` (`ss.py`), `POST /v1/manpower/import` +
    `GET /v1/manpower/import/{id}` (`manpower.py`).
  - **Web** `pages/Pages.tsx`: kartu SS & Manpower Inovasi memakai
    `canUpload = can('import','add')`, `disabledNote` diseragamkan; impor
    `isAdmin` dihapus.
  - Default hanya **admin + adm te** (inputer/planner/adm lce kehilangan
    akses Update Data bawaan; aktifkan lagi via halaman Users bila perlu).
  - Verifikasi: `tsc` + `vite build` web lolos, 4 modul Python compile OK,
    `flutter analyze lib` bersih + **131 test lolos** (mobile tidak berubah).
- **Modul Yazu Pumping Daily Check (2026-11-08, branch
  `feat/yazu-pumping-daily-check`)**:
  halaman baru grup **Operasional** menu **"Yazu Pumping Daily Check"** —
  checklist **harian** unit pompa dari spreadsheet yang sama dengan Yazu
  Pumping P2H (`1H9Hr36a4UVCHRkE799AyaCrsfDfNFYYZwYLev1wIgpI`), tab **Primer /
  MHP / Booster** (gid `258487670` / `359555334` / `1301719762`). Header lebih
  ringkas (15 kolom): `Waktu, ID Unit, HM, Nama, NRP, Role, Lokasi, Link
  Lokasi, Akurasi, Backlog (JSON item OPEN/CLOSED), Fungsi Loto, Fungsi
  Emergency Stop, Fungsi Control Panel, Komentar, Layak Operasi`. Tampilan
  **paritas Yazu Pumping P2H**: tab kategori + pivot HM bulanan + anomali + 1
  tombol **Sync Manual** + filter bulan/tahun. Kolom `Backlog` disimpan di DB
  (untuk kebutuhan berikutnya) tetapi **tidak ditampilkan** di halaman.
  - **DB** `infra/db/V67__yazu_pumping_dc.sql`: tabel `yazu_pumping_dc` +
    kolom `kategori`, UNIQUE (kategori,waktu,id_unit); `yazu_pumping_dc_sync_log`;
    menu `yazupumpingdc` (CHECK constraint diperbarui, izin disalin dari
    `yazupumping` + jaring pengaman admin).
  - **Backend** `app/api/v1/yazu_pumping_dc.py` prefix `/v1/yazu-pumping-dc`
    (`sync`/`stats`/`units`/`pivot?kategori=`/`raw`), gate sync
    `require_menu("yazupumpingdc","add")`; `main.py` (import + router +
    scheduler 06:00/18:00) + `users.py` MENUS + `config.py`
    (sheet id + 3 gid + `yazu_pumping_dc_csv_url`). `parse_rows` mengisi semua
    `DATA_COLS` (default None) seperti perbaikan P2H.
  - **Web** `pages/YazuPumpingDc.tsx` (klon YazuPumping.tsx) + `client.ts`
    (5 fungsi + tipe) + `Layout.tsx`/`App.tsx`/`Users.tsx` (menu key
    `yazupumpingdc`, label "Yazu Pumping Daily Check", ikon pompa+ceklis).
  - **Mobile** `features/yazu/presentation/yazu_pumping_dc_page.dart` (klon
    yazu_pumping_page.dart; reuse `yazu_models.dart` & `yazuComputeDeltas`);
    `yazuPumpingDcApiProvider`; provider `yazuPumpingDcKategori`/`Month`/
    `Pivot`/`Stats`; route `/yazupumpingdc`; `app_scaffold.dart` +
    `user_models.dart` (`permMenus` jadi 32 + `menuLabel`).
  - Verifikasi: `flutter analyze lib` bersih, **131 test lolos** (m7_test
    judul/menjadi 32), `tsc` + `vite build` web lolos, modul Python compile OK
    + parser diuji langsung ke 3 CSV (key lengkap; Primer 8 baris, Booster 18
    baris, MHP 0 baris).
- **Perbaikan izin SS/SSAB (2026-11-08, branch `fix/ss-require-menu`)**:
  halaman **Sugestion System** & **SS AB** menampilkan menu untuk role yang
  diberi izin (mis. `adm te`) tetapi API-nya menolak `403 Akses ditolak`.
  - **Root cause**: seluruh endpoint baca `ss.py` memakai
    `require_role("admin")` (hard-coded role admin), sehingga matriks izin di
    halaman Users tidak berpengaruh. Ini menyimpang dari modul data lain
    (`manpower`/`proker`/`hourmeter`) yang memakai `require_menu`.
  - **Perbaikan**: 16 endpoint diganti ke `require_menu` — endpoint halaman SS
    (`/filters`,`/kpi`,`/eiictm`,`/target-crew`,`/trend`,`/breakdown`,`/top`,
    `/top-nrp`,`/records`,`/staff-daily`,`/crew-daily`,`/export`) → `ss`/view;
    endpoint halaman SS AB (`/ab`,`/ab/export`,`/ab/export-waiting`) →
    `ssab`/view; `DELETE /all` → `ss`/delete. Import tetap `import`/add|view
    (gerbang Update Data, V66).
  - Default tidak berubah: seed `ss` & `ssab` all-FALSE untuk non-admin
    (V39/V57), jadi hanya role yang dicentang di halaman Users yang dapat
    akses. `require_menu` tetap menghormati `ROLE_INHERITS` (bool_or role+base).
  - Verifikasi: `py_compile` OK; tanpa perubahan web/mobile.
- **Drill-down Manpower (2026-11-08, branch `feat/manpower-drilldown`)**:
  halaman **Manpower** (grup `Manpowermanage`): klik data **"Kelompok"** di
  kartu **"Rincian per Section" / "Rincian per Crew"** → tabel
  **"Data Manpower — …· N orang"** difilter ke kelompok itu; klik label yang
  sudah aktif = batalkan (tampilkan semua). Tombol **Reset** ditambah di
  header tabel (dekat pemilih "25/50/100 / halaman") dan membersihkan SEMUA
  filter (dept/section/crew/status/search/section_label/crew_label), paritas
  dengan tombol Reset di bar filter atas.
  - Label kartu adalah **hasil derivasi** (bukan nilai kolom): crew NULL milik
    Dept Head tampil `'Dept Head'`; status General Crew tampil
    `'General Crew'`; NULL lainnya `'(belum diisi)'` — sehingga klik tidak bisa
    memakai filter `crew`/`section` mentah.
  - **API** `apps/api/app/api/v1/manpower.py`: `/v1/manpower/manage` menerima
    query baru `section_label` & `crew_label` (cocokkan persis ekspresi CASE
    yang sama seperti breakdown di `manage_dashboard`); perhitungan breakdown
    masing-masing dimensi melewatkan filter label miliknya sendiri (kartu tidak
    "kolaps" saat tabel difilter).
  - **Web** `ManpowerGroup.tsx`: baris breakdown dapat diklik (hover, highlight
    `bg-brand-50`, titik `●` pada label aktif), chip filter aktif di header
    tabel, tombol **Reset** dekat pemilih page-size. Baris breakdown yang sama
    menghitung filter aktif header (KPI header "Data Manpower — N orang"
    mengikuti filter).
  - **Mobile** `manpower_group_page.dart` + `_providers` + `_api`: paritas —
    label DataCell dapat diketuk (aktif = warna primary + `●` + bold), info
    filter aktif + tombol **Reset** di judul tabel, `ManpowerManageFilter`
    field baru `sectionLabel`/`crewLabel` (+ setter toggle-and-clear select
    manual Section/Crew, `hasFilter`), `manage()` kirim `section_label`/
    `crew_label`.
  - Verifikasi: `py_compile` OK; web `tsc` + `vite build` lolos;
    `flutter analyze lib` bersih + **131 test lolos** (baseline tidak berubah).
- **Preferensi pengguna (2026-11-08)**: setelah fitur lolos verifikasi
  (analyze/test/tsc/build/py_compile), **langsung merge `--no-ff` ke `main` +
  push `origin main` secara otomatis tanpa bertanya ulang** — kecuali masih ada
  keputusan yang perlu disetujui pengguna. Kode tetap dikerjakan di branch
  (jangan commit fitur langsung ke `main`); artefak non-kode tetap tidak
  di-commit.
- **Kategori Crew "Dept Head" (2026-11-08, branch `fix/crew-dept-head`)**:
  daftar opsi `CREWS` di `apps/api/app/api/v1/manpower.py` ditambah
  `"Dept Head"` agar selaras dengan opsi Section (sebelumnya `Dept Head` hanya
  ada di `SECTIONS`). Efeknya otomatis ke web & mobile karena dropdown
  filter/pengelompokan (bulk & per baris) mengambil daftar dari respons
  `GET /v1/manpower/manage` (`crews`), sekaligus validasi `PATCH /manage/{nrp}`
  dan `/manage/bulk` kini menerima crew `Dept Head`. Tidak ada perubahan
  web/mobile/DB. Verifikasi: `py_compile` OK.
- **Perbaikan lanjutan Crew "Dept Head" di DB (2026-11-08, branch
  `fix/manpower-crew-dept-head-db`)**: penyebab "ubah Crew NRP 61130113 tidak
  tersimpan" adalah CHECK constraint DB `manpower_profile_crew_check`
  (V50 + 'General Crew' dari V52) belum memuat `Dept Head`. Dropdown menerima
  nilainya dan validasi Python lolos, tetapi saat `UPDATE` postgres menolak
  (`violates check constraint`) → HTTP 500 → tidak ada perubahan. Pola ini
  sama dengan yang pernah diperbaiki di V49/V50/V52. Fix:
  `infra/db/V68__manpower_crew_dept_head.sql` men-drop & re-add constraint
  dengan daftar baru (Big Wheel, PCH, Mobile, Lighting, Pumping, Tyre, MTE,
  LCE, **Dept Head**, General Crew). Section/Status tidak berubah. Deploy:
  migrasi harus dijalankan manual (DB yang sudah ada tidak memakai
  `/docker-entrypoint-initdb.d`) —
  `docker exec -i mte-fs-db psql -U mte -d mte < infra/db/V68__manpower_crew_dept_head.sql`
  lalu `docker compose up -d --build api`.
- **Filter cepat "TL" di DBR Breakdown (2026-12-29, branch
  `feat/dbr-filter-tl`)**: halaman **DBR Breakdown** (grup menu Monitoring /
  Dashboard) punya tombol filter khusus **Pumping** (C/N diawali `WP`); ditambah
  tombol **TL** untuk unit kategori **Lighting** (C/N diawali `TL`). Kedua tombol
  saling eksklusif (klik tombol aktif = matikan), memakai parameter backend
  `prefix` 2 huruf (`cn_prefix = UPPER(:pfx)` — sudah ada, tanpa perubahan API).
  Saat filter aktif, dropdown Code dinonaktifkan/diabaikan (semua code).
  - **Web** `Pages.tsx` DbrPage: state `pumping` → `pfx: '' | 'WP' | 'TL'`,
    tombol `Pumping` & `TL`.
  - **Mobile** `dbr_providers.dart` DbrFilter: field `prefix` (+ getter
    `pumping`/`tl`, `setPrefix`/`setPumping`/`setTl`), query kirim `prefix`;
    `dbr_page.dart`: FilterChip `TL` + dropdown Code nonaktif saat prefix aktif.
    Tes `dbr_test.dart` ditambah kasus TL + eksklusivitas Pumping↔TL.
  - Verifikasi: web `tsc` + `vite build` lolos, `flutter analyze lib` bersih,
    `flutter test` 139 lolos + 1 gagal **sudah ada sebelumnya di main**
    (`activity_test.dart` catChoices — tidak terkait DBR).
- **DBR Breakdown: Code aktif saat WP/TL + Search Trouble (2026-12-29, branch
  `feat/dbr-code-search-trouble`)**: dropdown **Code** kini tetap aktif dan
  digabung (AND) dengan filter prefix **Pumping** (`WP`) / **TL** (sebelumnya
  dinonaktifkan & diabaikan saat prefix aktif). Ditambah kotak **Search
  Trouble** di sisi kanan baris filter: memfilter baris yang deskripsi
  `trouble`-nya mengandung kata yang diketik (case-insensitive).
  - **Backend** `dbr.py` `/records`: parameter baru `trouble` →
    `trouble ILIKE :tr` (`%kata%`, di-trim); prefix + code + trouble saling
    AND — sudah didukung tanpa perubahan skema.
  - **Web** `Pages.tsx` DbrPage: state `q` (search), input "Search Trouble..."
    di kanan (`ml-auto`, Enter untuk cari), dropdown Code tidak lagi disabled
    (pilih code langsung reload), `load` kirim `code` + `trouble`.
  - **Mobile** `dbr_api.dart` + `dbr_providers.dart`: field `trouble` di
    DbrFilter (+ `apply(trouble:)` trim, query `trouble`), `setPrefix` tidak
    lagi mengosongkan code, query kirim `code` selalu; `dbr_page.dart`: Code
    dropdown aktif, TextField "Search Trouble" (submit keyboard), tombol
    Tampilkan ikut kirim trouble. Tes `dbr_test.dart`: 6 kasus lolos (TL,
    code+prefix, search trouble).
  - Verifikasi: `py_compile` ok, web `tsc` + `vite build` lolos,
    `flutter analyze lib` bersih, `flutter test` 140 lolos + 1 gagal yang
    sudah ada sebelumnya di main (`activity_test.dart` catChoices).
- **DBR Breakdown: Total sejajar Last update (2026-12-29, branch
  `fix/dbr-total-sejajar-lastupdate`)**: info `Total 207` dipindah dari baris
  filter ke satu baris dengan `Last update` menjadi format
  `Total 207 data - Last update: 29/12/2026 06:33 oleh rahman`.
  - **Web** `Pages.tsx` DbrPage: span Total di baris filter dihapus; blok
    `lastUp` menampilkan `Total {n} data` + ` - Last update: ... oleh ...`
    (hanya bagian Last update bila `updated_at` ada).
  - **Mobile** `dbr_page.dart`: blok `maybeWhen` Last update dihapus; di dalam
    `recAsync.when(data:)` satu `Text` menggabungkan
    `Total {n} data` + ` - Last update: ... oleh ...` (join ` - `).
  - Verifikasi: web `tsc` + `vite build` lolos, `flutter analyze lib` bersih,
    `flutter test` 140 lolos + 1 gagal pre-existing (`activity_test.dart`).

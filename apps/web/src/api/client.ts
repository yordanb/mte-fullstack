import axios from 'axios'

export const api = axios.create({ baseURL: '/api' })

/** Ambil pesan {detail} FastAPI agar error 400/422 terbaca manusia. */
export function errMsg(e: unknown): string {
  const d = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  if (Array.isArray(d)) return d.map((x) => (x as { msg?: string })?.msg ?? JSON.stringify(x)).join('; ')
  if (typeof d === 'string' && d) return d
  return String(e)
}

/** Tanggal lokal (YYYY-MM-DD) — JANGAN pakai toISOString (UTC, bisa beda hari). */
export function todayLocal(daysAgo = 0) {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** Tanggal 1 bulan berjalan (format YYYY-MM-DD, waktu lokal). */
export function monthStartLocal() {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-01`
}

api.interceptors.request.use((c) => {
  const t = localStorage.getItem('mte_token')
  if (t) c.headers.Authorization = `Bearer ${t}`
  return c
})

api.interceptors.response.use(
  (r) => r,
  (e) => {
    // Token kedaluwarsa/ditolak -> paksa kembali ke halaman login.
    if (e?.response?.status === 401 && localStorage.getItem('mte_token')) {
      localStorage.clear()
      window.dispatchEvent(new Event('mte:unauthorized'))
    }
    return Promise.reject(e)
  },
)

export type LabRow = {
  lab_no: string; vesselid: string; unit_id: string; model: string
  sample_date: string; date_taken?: string; lead_time?: number | null
  oil_weight?: string | null; unit_time?: number | null; unit_time_oils?: number | null
  condition: string
  visc?: number | null; fuel?: number | null; soot?: number | null
  oxi?: number | null; nitr?: number | null; water?: number | null; tbn?: number | null
  si?: number | null; fe: number | null; cu?: number | null; al: number | null
  cr?: number | null; pb?: number | null; na?: number | null
  grade_visc?: string | null; grade_fuel?: string | null; grade_soot?: string | null
  grade_oxi?: string | null; grade_nitr?: string | null; grade_water?: string | null
  grade_tbn?: string | null; grade_si?: string | null; grade_fe?: string | null
  grade_cu?: string | null; grade_al?: string | null; grade_cr?: string | null
  grade_pb?: string | null; grade_na?: string | null
  english_description?: string
}

export async function login(username: string, password: string) {
  const r = await api.post('/v1/auth/login', { username, password })
  localStorage.setItem('mte_token', r.data.access_token)
  localStorage.setItem('mte_role', r.data.role)
  return r.data
}

export type Perms = Record<string, { view: boolean; add: boolean; edit: boolean; delete: boolean }>

/** Hak akses halaman/tombol. admin selalu penuh. */
export function can(menu: string, act: 'view' | 'add' | 'edit' | 'delete'): boolean {
  if ((localStorage.getItem('mte_role') ?? '') === 'admin') return true
  try {
    const p = JSON.parse(localStorage.getItem('mte_perm') ?? '{}') as Perms
    return !!p[menu]?.[act]
  } catch { return false }
}

export function isAdmin(): boolean {
  return (localStorage.getItem('mte_role') ?? '') === 'admin'
}

export async function fetchMe() {
  const r = await api.get('/v1/users/me')
  localStorage.setItem('mte_role', r.data.role)
  localStorage.setItem('mte_perm', JSON.stringify(r.data.permissions))
  return r.data as { username: string; role: string; avatar_url?: string | null; permissions: Perms }
}

export async function changePassword(body: { old_password: string; new_password: string }) {
  const r = await api.patch('/v1/users/password', body)
  return r.data
}

export async function uploadAvatar(file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await api.post('/v1/users/avatar', fd)
  return r.data as { avatar_url: string }
}

export function avatarUrl(username: string) {
  return `/api/v1/users/avatar/${username}?token=${localStorage.getItem('mte_token') ?? ''}`
}

export type Notif = {
  imports: { id: string; filename: string; sheet?: string | null; status: string; ok_rows: number; fail_rows: number; total_rows: number; uploaded_by?: string | null; created_at?: string }[]
  activities: { id: string; date: string; title: string; category?: string | null; cn?: string | null; created_by?: string | null; created_at?: string; photos?: number }[]
}

export async function fetchNotifications() {
  const r = await api.get('/v1/users/notifications')
  return r.data as Notif
}

export async function fetchUsers() {
  const r = await api.get('/v1/admin/users')
  return r.data.data as { username: string; role: string; created_at?: string }[]
}

export async function createUser(body: { username: string; password: string; role: string }) {
  const r = await api.post('/v1/admin/users', body)
  return r.data
}

export async function patchUser(username: string, body: { role?: string; password?: string }) {
  const r = await api.patch(`/v1/admin/users/${username}`, body)
  return r.data
}

export async function deleteUser(username: string) {
  const r = await api.delete(`/v1/admin/users/${username}`)
  return r.data
}

export type PermRow = {
  role: string; menu: string
  can_view: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean
}

export async function fetchPerms() {
  const r = await api.get('/v1/admin/permissions')
  return r.data.data as PermRow[]
}

export async function setPerm(body: PermRow) {
  const r = await api.put('/v1/admin/permissions', body)
  return r.data
}

export type AuditRow = {
  id: number; created_at: string; username?: string | null; role?: string | null
  method: string; path: string; status: number; ip?: string | null; user_agent?: string | null
}

export async function fetchAudit(params: Record<string, string | number | undefined>) {
  const r = await api.get('/v1/admin/audit', { params })
  return r.data as { total: number; page: number; page_size: number; data: AuditRow[] }
}

export type ProjUpdate = {
  id: string; date: string; progress: number; status: string; note?: string | null
  created_by?: string | null; photos?: number; photo_list?: { id: string; orig_name?: string | null }[]
}

export type ProjStage = {
  id: string; name: string; plan_start?: string | null; plan_end?: string | null
  weight?: number | null; progress: number; derived: string
  latest?: ProjUpdate | null; updates: ProjUpdate[]
}

export type Project = {
  id: string; name: string; description?: string | null; pic?: string | null
  cn?: string | null; crew?: string | null; target_date?: string | null
  progress: number; derived: string; nstage: number; stages?: ProjStage[]
}

export async function fetchProjects(params: Record<string, string | number | undefined>) {
  const r = await api.get('/v1/projects', { params })
  return r.data as { total: number; page: number; page_size: number; data: Project[] }
}

export async function fetchProject(id: string) {
  const r = await api.get(`/v1/projects/${id}`)
  return r.data as Project
}

export async function createProject(body: Record<string, string | null>) {
  const r = await api.post('/v1/projects', body)
  return r.data
}

export async function patchProject(id: string, body: Record<string, string | null>) {
  const r = await api.patch(`/v1/projects/${id}`, body)
  return r.data
}

export async function deleteProject(id: string) {
  const r = await api.delete(`/v1/projects/${id}`)
  return r.data
}

export async function addStage(pid: string, body: Record<string, string | number | null>) {
  const r = await api.post(`/v1/projects/${pid}/stages`, body)
  return r.data
}

export async function patchStage(sid: string, body: Record<string, string | number | null>) {
  const r = await api.patch(`/v1/projects/stages/${sid}`, body)
  return r.data
}

export async function deleteStage(sid: string) {
  const r = await api.delete(`/v1/projects/stages/${sid}`)
  return r.data
}

export async function addProjectUpdate(sid: string, fd: FormData, onProgress?: (pct: number) => void) {
  const r = await api.post(`/v1/projects/stages/${sid}/updates`, fd, {
    onUploadProgress: (e) => { if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100)) },
  })
  return r.data
}

export async function patchProjectUpdate(uid: string, body: Record<string, string | number | null>) {
  const r = await api.patch(`/v1/projects/updates/${uid}`, body)
  return r.data
}

export async function deleteProjectUpdate(uid: string) {
  const r = await api.delete(`/v1/projects/updates/${uid}`)
  return r.data
}

export async function deleteProjectPhoto(uid: string, pid: string) {
  const r = await api.delete(`/v1/projects/updates/${uid}/photos/${pid}`)
  return r.data
}

export function projectPhotoUrl(uid: string, pid: string) {
  return `/api/v1/projects/updates/${uid}/photos/${pid}?token=${localStorage.getItem('mte_token') ?? ''}`
}

export type SafetyCoverage = {
  section: string | null; n: number; mekanik: number; pengawas: number; hari: number; terakhir?: string | null
}

export type SafetyCompliance = {
  total: number; x0: number; x1: number; x2: number; x3: number; x4: number; x5: number; x6: number
  p6_empty: number; fu_empty: number
}

export type SafetyRow = {
  id: number; submitted_at: string
  pengawas_nama?: string | null; pengawas_nrp?: string | null
  mekanik_nama?: string | null; mekanik_nrp?: string | null
  grade?: string | null; section?: string | null
  doc6pas_url?: string | null; doc6pas_file?: string | null
  bisa6pas?: string | null; p1_doa?: string | null; p2_apd?: string | null
  p2_stretch?: string | null; p3_housekeeping?: string | null
  p3_doc?: string | null; p3_desc?: string | null
  p4_alat?: string | null; p4_doc?: string | null; p4_desc?: string | null
  p5_prosedur?: string | null; vlog_url?: string | null; vlog_file?: string | null
  vlog_desc?: string | null; p6_tindakan?: string | null; p6_desc?: string | null
  followup?: string | null; area_bomak?: string | null; job_desc?: string | null
}

export async function fetchSafetyCoverage(year: number, month: number) {
  const r = await api.get('/v1/safety/coverage', { params: { year, month } })
  return r.data as { year: number; month: number; coverage: SafetyCoverage[]; compliance: SafetyCompliance; sections: string[] }
}

export async function fetchSafetyRecords(params: Record<string, string | number | boolean | undefined>) {
  const r = await api.get('/v1/safety/records', { params })
  return r.data as { total: number; page: number; page_size: number; data: SafetyRow[] }
}

export async function fetchSafetyExport(params: Record<string, string | undefined>) {
  const r = await api.get('/v1/safety/export', { params })
  return r.data as { total: number; data: { mekanik_nama?: string | null; submitted_at: string }[] }
}

export async function syncSafety() {
  const r = await api.post('/v1/safety/sync')
  return r.data as { fetched: number; ok: number; fail: number; errors: { row: number; error: string }[] }
}

export async function fetchSafetyLatestSync() {
  const r = await api.get('/v1/safety/latest-sync')
  return r.data as { finished_at?: string; fetched?: number; ok_rows?: number; fail_rows?: number; synced_by?: string } | Record<string, never>
}

export function driveThumb(fileId: string, w = 400) {
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w${w}`
}

export async function fetchRibiCoverage(year: number, month: number) {
  const r = await api.get('/v1/r1bi/coverage', { params: { year, month } })
  return r.data as { year: number; month: number; coverage: { section: string | null; n: number; pekerja: number; high: number; hari: number; terakhir?: string | null }[]; compliance: { total: number; high: number }; sections: string[] }
}

export async function fetchRibiRecords(params: Record<string, string | number | undefined>) {
  const r = await api.get('/v1/r1bi/records', { params })
  return r.data as { total: number; page: number; page_size: number; data: Record<string, string | number | null>[] }
}

export async function syncRibi() {
  const r = await api.post('/v1/r1bi/sync')
  return r.data as { fetched: number; ok: number; fail: number; errors: { row: number; error: string }[] }
}

export async function fetchRibiLatestSync() {
  const r = await api.get('/v1/r1bi/latest-sync')
  return r.data as { finished_at?: string; ok_rows?: number } | Record<string, never>
}

export async function fetchRibiExport(params: Record<string, string | undefined>) {
  const r = await api.get('/v1/r1bi/export', { params })
  return r.data as { total: number; data: { nama?: string | null; tanggal: string; staff_ribi?: string | null }[] }
}

export async function fetchResults(vesselid: string, unit_id?: string): Promise<LabRow[]> {
  const r = await api.get('/v1/results', { params: { vesselid, unit_id, limit: 20 } })
  return r.data.data
}

export type OilLatestMeta = { updated_at?: string | null; updated_by?: string | null }

export async function fetchLatestPerUnit(
  limit = 50, prefix?: string, condition?: string, aktifOnly?: boolean,
): Promise<{ data: LabRow[]; updated_at?: string | null; updated_by?: string | null }> {
  const r = await api.get('/v1/results/latest-per-unit',
    { params: { limit, prefix, condition, aktif_only: aktifOnly } })
  return { data: r.data.data, updated_at: r.data.updated_at, updated_by: r.data.updated_by }
}

export async function fetchFleetAlerts(prefix: string) {
  const r = await api.get('/v1/fleet/alerts', { params: { prefix, limit: 50 } })
  return r.data.data as LabRow[]
}

export async function uploadExcel(file: File, dry_run: boolean) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await api.post('/v1/imports', fd, { params: { dry_run } })
  return r.data
}

export type ImportStatus = {
  id: string; filename: string; status: string
  total_rows: number; ok_rows: number; fail_rows: number
  processed_rows: number; uploaded_by?: string; created_at?: string
}

export async function fetchImportStatus(id: string): Promise<ImportStatus> {
  const r = await api.get(`/v1/imports/${id}`)
  return r.data
}

export async function fetchLatestImport(sheet?: string): Promise<ImportStatus | null> {
  const r = await api.get('/v1/imports/latest', sheet ? { params: { sheet } } : undefined)
  return r.data?.id ? r.data : null
}

export type DriveFile = {
  id: string; name: string; mime_type?: string | null
  modified_time?: string | null; size?: string | null
  module: string | null; module_label: string | null; supported: boolean
  synced?: boolean; last_sync_at?: string | null; last_sync_import_id?: string | null
  changed_since_sync?: boolean; in_progress?: boolean
}

export type DriveFilesResp = {
  folder_id: string; folder_url: string; mode: string
  modules: { key: string; label: string; description: string }[]
  files: DriveFile[]; hint?: string | null
}

export async function fetchDriveFiles(): Promise<DriveFilesResp> {
  const r = await api.get('/v1/drive/files')
  return r.data
}

export async function syncDriveFile(
  file_id: string, file_name: string,
  opts?: { modified_time?: string | null; force?: boolean },
) {
  const r = await api.post('/v1/drive/sync', {
    file_id, file_name, modified_time: opts?.modified_time ?? null, force: opts?.force ?? false,
  })
  return r.data as {
    import_id: string; module?: string; module_label?: string
    filename?: string; status: string
    reason?: string; message?: string; synced_at?: string | null
  }
}

export async function fetchDriveSyncStatus(id: string) {
  const r = await api.get(`/v1/drive/sync/${id}`)
  return r.data as ImportStatus & {
    sheet?: string | null; module?: string | null; module_label?: string | null
    errors?: unknown
  }
}

export type DbrRow = {
  id: number; date: string; cn: string; section?: string | null
  trouble?: string | null; code?: string | null; hm_start?: string | null
  loc?: string | null; start_breakdown?: string | null; start_time?: string | null
  finish_time?: string | null; total?: string | null; wo?: string | null
  notification?: string | null; action?: string | null
  mechanic?: string | null; gl?: string | null
}

export async function fetchDbr(params: Record<string, string | number | boolean | undefined>) {
  const r = await api.get('/v1/dbr/records', { params })
  return r.data as {
    total: number; page: number; page_size: number; data: DbrRow[]
    updated_at?: string | null; updated_by?: string | null
  }
}

export async function fetchDbrCodes(): Promise<string[]> {
  const r = await api.get('/v1/dbr/codes')
  return r.data.data
}

export type DbrStats = {
  granularity: string
  exclude_continue?: boolean; excluded_continue?: number
  series: { period: string; prefix: string; n: number }[]
  top_trouble: { k: string; v: number }[]
  top_section: { k: string; v: number }[]
  top_code: { k: string; v: number }[]
  top_cn: { k: string; v: number }[]
  summary: { total: number; units: number; days: number; empty_code: number }
}

export async function fetchDbrStats(params: Record<string, string | boolean | undefined>) {
  const r = await api.get('/v1/dbr/stats', { params })
  return r.data as DbrStats
}

export async function uploadDbr(file: File) {
  const fd = new FormData()
  fd.append('file', file)
  const r = await api.post('/v1/dbr/imports', fd)
  return r.data
}

export type Equipment = {
  cn: string; cn_prefix?: string; category: string
  unit_model?: string | null; unit_type?: string | null; unit_product?: string | null
  cn_serial_no?: string | null; cn_year?: number | null; cn_lokasi?: string | null
  status?: string | null; operasional?: string | null; pump_group?: string | null
  engine_model?: string | null; engine_merk?: string | null; engine_serial_no?: string | null
  arrived_date?: string | null; arrived_year?: number | null; arrived_month?: number | null
  arrived_hm?: number | null; lokasi?: string | null
  remark?: string | null; offhire?: string | null; aktif?: boolean
  specs?: Record<string, string | number | null>
}

export async function fetchEquipment(params: Record<string, string | number | boolean | undefined>) {
  const r = await api.get('/v1/equipment', { params })
  return r.data as { total: number; page: number; page_size: number; data: Equipment[] }
}

export async function fetchEquipmentOne(cn: string): Promise<Equipment | null> {
  try {
    const r = await api.get(`/v1/equipment/${cn}`)
    return r.data as Equipment
  } catch {
    return null
  }
}

export async function fetchVesselUnits(vesselid: string): Promise<string[]> {
  const r = await api.get('/v1/results/units', { params: { vesselid } })
  return r.data.data
}

export async function downloadFuiPdf(cn: string) {
  const r = await api.get('/v1/fui/report.pdf', { params: { cn }, responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `FUI-${cn}.pdf`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function downloadPamaPdf(cn: string) {
  const r = await api.get('/v1/fui/pama.pdf', { params: { cn }, responseType: 'blob' })
  const url = URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `PAMA-${cn}.pdf`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function fetchSuggestions(category: string) {
  const r = await api.get('/v1/fui/suggestions', { params: { category } })
  return r.data as { category: string; data: (LabRow & { unit_type?: string | null; unit_product?: string | null })[] }
}

export type Suggest = {
  id: string; suggestion: string; pic?: string | null
  created_by?: string | null; created_at?: string
}

export async function addSuggest(body: { lab_no: string; suggestion: string; pic?: string }) {
  const r = await api.post('/v1/fui/suggests', body)
  return r.data
}

export async function fetchSuggestHistory(lab_no: string) {
  const r = await api.get('/v1/fui/suggests', { params: { lab_no } })
  return r.data as { lab_no: string; data: Suggest[] }
}

export type SuggestReportRow = {
  lab_no: string; vesselid: string; unit_id: string; sample_date: string
  unit_time?: number | null; condition: string
  unit_type?: string | null; unit_product?: string | null
  suggest_count: number; latest_suggestion?: string | null; latest_pic?: string | null
  latest_by?: string | null; latest_at?: string | null
}

export async function fetchSuggestReport(params: Record<string, string | number | boolean | undefined>) {
  const r = await api.get('/v1/fui/suggest-report', { params })
  return r.data as { total: number; page: number; page_size: number; data: SuggestReportRow[] }
}

/** Kontrak payload template FUI (apps/web/public/fui) — lihat README oc-fui-html. */
export type FuiDailyRow = {
  date: string; cn: string; section: string; trouble: string
  hmStart: string; loc: string; startTime: string; finishTime: string
  total: string; action: string; mechanic: string; mechanic2: string
}

export type FuiFollowupRow = {
  cause: string; alternativeAction: string; actionTaken: string
}

export type FuiOilRow = {
  labNo: string; sample: string; taken: string; leadTime?: number | null
  oil: string; hm?: number | null; hmOil?: number | null
  visc?: number | null; fuel?: number | null; soot?: number | null
  oxi?: number | null; nitr?: number | null; water?: number | null; tbn?: number | null
  si?: number | null; fe?: number | null; cu?: number | null; al?: number | null
  cr?: number | null; pb?: number | null; na?: number | null
  grades: Record<string, string | null>
  condition: string
}

export type FuiOilTable = { unit: string; condition: string; rows: FuiOilRow[] }

export type FuiPayload = {
  company: { name: string; tagline: string; logo: string }
  document: { title: string; unitCode: string }
  report: { no: string; date: string; site: string; page: string }
  machine: {
    code: string; codeDup: string; model: string; serialNo: string
    lifetimeOfEngine: string; smr: string
  }
  sections: {
    technicalDataAnalyst: string; dailyBreakdown: string
    alternativeActionFromCause: string; actionTakenByMechanics: string
  }
  labels: { unitCode: string }
  technicalDataAnalyst: { image: string; text: string }
  oilTables?: FuiOilTable[]
  dailyBreakdown: FuiDailyRow[]
  followUpRows: FuiFollowupRow[]
  signOff: { actionDate: string; hmUnit: string; mechanic: string; signatureUrl: string }
  found?: boolean
  source?: {
    unit: string; dbr_rows: number; oil_rows: number
    oil_tables?: number; suggest_rows: number
  }
}

/** Prefill FUI dari DB (equipment + DBR + oil + saran follow-up). */
export async function fetchFuiGenerate(cn: string): Promise<FuiPayload> {
  const r = await api.get('/v1/fui/generate', { params: { cn } })
  return r.data as FuiPayload
}

/* ---------------------------------------------------------------------------
   Tabel "10 oil terakhir per component" untuk blok Technical Data Analyst.
   Caranya sama dengan halaman FUI: daftar component dari `fetchVesselUnits`,
   lalu `fetchResults` per component dan ambil 10 sample terbaru.
   --------------------------------------------------------------------------- */

const OIL_GRADE_KEYS = [
  'visc', 'fuel', 'soot', 'oxi', 'nitr', 'water', 'tbn',
  'si', 'fe', 'cu', 'al', 'cr', 'pb', 'na',
] as const

function dmy(v?: string | null): string {
  if (!v) return ''
  const d = new Date(v)
  if (isNaN(d.getTime())) return String(v)
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm}/${d.getFullYear()}`
}

function toFuiOilRow(l: LabRow): FuiOilRow {
  const raw = l as unknown as Record<string, unknown>
  const num = (k: string) => (typeof raw[k] === 'number' ? raw[k] as number : null)
  const grades: Record<string, string | null> = {}
  for (const k of OIL_GRADE_KEYS) {
    const g = raw[`grade_${k}`]
    grades[k] = typeof g === 'string' ? g : null
  }
  const row: Record<string, unknown> = {
    labNo: l.lab_no || '',
    sample: dmy(l.sample_date),
    taken: dmy(l.date_taken),
    leadTime: l.lead_time ?? null,
    oil: l.oil_weight ?? '',
    hm: num('unit_time'),
    hmOil: num('unit_time_oils'),
    grades,
    condition: l.condition || '',
  }
  for (const k of OIL_GRADE_KEYS) row[k] = num(k)
  return row as unknown as FuiOilRow
}

/** 10 oil terbaru per component milik 1 unit — sama seperti submenu FUI. */
export async function fetchFuiOilTables(vesselid: string): Promise<FuiOilTable[]> {
  const units = await fetchVesselUnits(vesselid)
  const perUnit = await Promise.all(units.map(async (unit) => {
    const rows = (await fetchResults(vesselid, unit)).slice(0, 10).map(toFuiOilRow)
    return { unit, condition: rows[0]?.condition ?? '', rows }
  }))
  return perUnit.filter((t) => t.rows.length > 0)
}

/** Boleh tulis (inputer/admin). Viewer read-only. */
export function canWrite(): boolean {
  return localStorage.getItem('mte_role') !== 'viewer'
}

export async function createEquipment(body: Partial<Equipment>) {
  const r = await api.post('/v1/equipment', body)
  return r.data
}

export async function patchEquipment(cn: string, body: Partial<Equipment>) {
  const r = await api.patch(`/v1/equipment/${cn}`, body)
  return r.data
}

export type EquipmentPopulasiResult = {
  file: string
  total_cn: number
  activated: number
  deactivated: number
  not_found: string[]
}

export async function importEquipmentPopulasi(file: File): Promise<EquipmentPopulasiResult> {
  const form = new FormData()
  form.append('file', file)
  const r = await api.post('/v1/equipment/populasi', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return r.data
}

export type Activity = {
  id: string; date: string; title: string; description?: string | null
  category?: string | null; crew?: string | null; cn?: string | null; hm?: number | null; shift?: number | null; created_by?: string | null
  created_at?: string; photos?: { id: string; orig_name?: string | null; content_type?: string | null }[]
  photos_count?: number; cover_id?: string | null
  // Gland packing replacement fields
  replaceGlandPacking?: boolean;
  replaceGlandPackingCn?: string | null;
  replaceGlandPackingHm?: number | null;
  replaceGlandPackingDate?: string | null;
}

/** True bila content_type menandakan video (mis. "video/mp4"). */
export function isVideoType(ct?: string | null): boolean {
  return (ct ?? '').toLowerCase().startsWith('video/')
}

export async function fetchActivityMonth(year: number, month: number, crew?: string, category?: string) {
  const r = await api.get('/v1/activities/month', { params: { year, month, crew, category } })
  return r.data.counts as Record<string, number>
}

export async function fetchActivityRecap(year: number, month: number, crew?: string, category?: string) {
  const r = await api.get('/v1/activities/recap', { params: { year, month, crew, category } })
  return r.data.data as Activity[]
}

export async function fetchActivityFilters(year?: number, month?: number) {
  const r = await api.get('/v1/activities/filters', { params: { year, month } })
  return r.data as { crews: string[]; categories: string[] }
}

export async function fetchActivitiesByDate(date: string) {
  const r = await api.get('/v1/activities', { params: { date } })
  return r.data.data as Activity[]
}

export async function fetchActivity(id: string) {
  const r = await api.get(`/v1/activities/${id}`)
  return r.data as Activity
}

export async function createActivity(fd: FormData, onProgress?: (pct: number) => void) {
  const r = await api.post('/v1/activities', fd, {
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100))
    },
  })
  return r.data as { id: string }
}

export async function patchActivity(id: string, body: Record<string, string | null | number | boolean | null>) {
  const r = await api.patch(`/v1/activities/${id}`, body)
  return r.data
}

export async function setGlandPacking(
  cn: string, hm: number, date: string
): Promise<{ ok: boolean }> {
  const r = await api.post('/v1/glandpacking', {
    cn,
    hm,
    replace_date: date,
  })
  return r.data
}

export async function fetchGlandPackingHistory() {
  const r = await api.get('/v1/glandpacking/history')
  return r.data.data as { cn: string; last_date: string; last_hm: number; history: string[] }[]
}

export async function deleteActivity(id: string) {
  const r = await api.delete(`/v1/activities/${id}`)
  return r.data
}

export async function deleteActivityPhoto(aid: string, pid: string) {
  const r = await api.delete(`/v1/activities/${aid}/photos/${pid}`)
  return r.data
}

export async function addActivityPhotos(aid: string, files: File[], onProgress?: (pct: number) => void) {
  const fd = new FormData()
  files.forEach((f) => fd.append('files', f))
  const r = await api.post(`/v1/activities/${aid}/photos`, fd, {
    onUploadProgress: (e) => {
      if (onProgress && e.total) onProgress(Math.round((e.loaded / e.total) * 100))
    },
  })
  return r.data
}

export function activityPhotoUrl(aid: string, pid: string) {
  return `/api/v1/activities/${aid}/photos/${pid}?token=${localStorage.getItem('mte_token') ?? ''}`
}

// ─── Staging Pump ──────────────────────────────────────────

export type StagingPump = {
  id: number
  pump_cn: string
  role_order: number
  role_label: string
  unit_type?: string | null
  unit_model?: string | null
}
export type StagingGroup = {
  id: number
  group_no: number
  sump_name?: string | null
  system_type: string
  is_active: boolean
  pumps: StagingPump[]
}
export type StagingChange = {
  id: number
  group_id: number
  period: string
  change_type: string
  pump_cn?: string | null
  from_value?: string | null
  to_value?: string | null
  changed_by: string
  changed_at: string
  group_no?: number
  sump_name?: string | null
  system_type?: string
}

export async function fetchStagingGroups(period?: string): Promise<{ period: string; data: StagingGroup[] }> {
  const r = await api.get('/v1/staging/groups', { params: { period } })
  return r.data
}
export async function fetchStagingGroup(id: number, period?: string): Promise<StagingGroup & { changes: StagingChange[] }> {
  const r = await api.get(`/v1/staging/groups/${id}`, { params: { period } })
  return r.data
}
export async function createStagingGroup(body: { group_no: number; sump_name?: string; system_type: string; is_active?: boolean }) {
  const r = await api.post('/v1/staging/groups', body)
  return r.data
}
export async function patchStagingGroup(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/staging/groups/${id}`, body)
  return r.data
}
export async function deleteStagingGroup(id: number) {
  const r = await api.delete(`/v1/staging/groups/${id}`)
  return r.data
}
export async function addStagingPump(gid: number, body: { pump_cn: string; role_order: number }, period?: string) {
  const r = await api.post(`/v1/staging/groups/${gid}/pumps`, body, { params: { period } })
  return r.data
}
export async function patchStagingPump(id: number, body: { pump_cn?: string; role_order?: number }) {
  const r = await api.patch(`/v1/staging/pumps/${id}`, body)
  return r.data
}
export async function deleteStagingPump(id: number) {
  const r = await api.delete(`/v1/staging/pumps/${id}`)
  return r.data
}
export async function reorderStagingPumps(body: { group_id: number; period: string; items: { id: number; role_order: number }[] }) {
  const r = await api.post('/v1/staging/reorder', body)
  return r.data
}
export async function moveStagingPump(pump_id: number, to_group_id: number, to_role_order: number) {
  const r = await api.post('/v1/staging/move', { pump_id, to_group_id, to_role_order })
  return r.data
}
export async function copyStagingConfig(from_period: string, to_period: string) {
  const r = await api.post('/v1/staging/copy', { from_period, to_period })
  return r.data
}
export async function fetchStagingChanges(period?: string, group_id?: number): Promise<{ data: StagingChange[] }> {
  const r = await api.get('/v1/staging/changes', { params: { period, group_id } })
  return r.data
}
export async function searchStagingEquipment(q: string): Promise<{ data: { cn: string; unit_type: string | null; unit_model: string | null; aktif: boolean }[] }> {
  const r = await api.get('/v1/staging/equipment', { params: { q } })
  return r.data
}

// ─── Minute of Meeting ───────────────────────────────────

export type MomMeeting = {
  id: number; title: string; meeting_date: string; location?: string | null
  category: string; status: string; created_by?: string | null
  created_at?: string; updated_at?: string
  total_items?: number; open_items?: number
}

export type MomAgenda = {
  id: number; meeting_id: number; seq: number
  title: string; discussion?: string | null
  created_at?: string; updated_at?: string
  total_items?: number; open_items?: number
}

export type MomItem = {
  id: number; meeting_id: number; agenda_id?: number | null; item_no: number
  description: string; pic?: string | null; due_date?: string | null
  priority: string; status: string; notes?: string | null
  created_at?: string; updated_at?: string
}

export async function fetchMomMeetings(status?: string, category?: string): Promise<{ data: MomMeeting[] }> {
  const r = await api.get('/v1/mom/meetings', { params: { status, category } })
  return r.data
}
export async function createMomMeeting(body: { title: string; meeting_date: string; location?: string; category: string; status: string }) {
  const r = await api.post('/v1/mom/meetings', body)
  return r.data
}
export async function fetchMomMeeting(id: number): Promise<MomMeeting & { agendas: MomAgenda[]; items: MomItem[] }> {
  const r = await api.get(`/v1/mom/meetings/${id}`)
  return r.data
}
export async function patchMomMeeting(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/mom/meetings/${id}`, body)
  return r.data
}
export async function deleteMomMeeting(id: number) {
  const r = await api.delete(`/v1/mom/meetings/${id}`)
  return r.data
}
export async function copyMomMeeting(body: { from_meeting_id: number; title: string; meeting_date: string; location?: string; carry_open_items: boolean }) {
  const r = await api.post('/v1/mom/meetings/copy', body)
  return r.data
}
export async function fetchPreviousMeeting(mid: number): Promise<{ data: { id: number; title: string; meeting_date: string; status: string; open_count: number; items: { id: number; description: string; pic?: string | null; due_date?: string | null; priority: string; status: string; notes?: string | null; agenda_title?: string | null }[] } | null }> {
  const r = await api.get(`/v1/mom/meetings/${mid}/previous`)
  return r.data
}
export async function carryMomItem(mid: number, itemId: number, targetAgendaId: number) {
  const r = await api.post(`/v1/mom/meetings/${mid}/carry/${itemId}`, { target_agenda_id: targetAgendaId })
  return r.data
}
export async function addMomAgenda(meetingId: number, body: { title: string; discussion?: string }) {
  const r = await api.post(`/v1/mom/meetings/${meetingId}/agendas`, body)
  return r.data
}
export async function patchMomAgenda(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/mom/agendas/${id}`, body)
  return r.data
}
export async function deleteMomAgenda(id: number) {
  const r = await api.delete(`/v1/mom/agendas/${id}`)
  return r.data
}
export async function addMomItem(agendaId: number, body: { description: string; pic?: string; due_date?: string; priority: string; status: string; notes?: string }) {
  const r = await api.post(`/v1/mom/agendas/${agendaId}/items`, body)
  return r.data
}
export async function patchMomItem(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/mom/items/${id}`, body)
  return r.data
}

// ─── Minute of Meeting 2 (weekly SPEX pumping) ───────────

export type Mom2Meeting = {
  id: number; period: string; week?: number | null; meeting_date: string
  participants?: string | null; status: string; created_by?: string | null
  created_at?: string; updated_at?: string
  total_items?: number; open_items?: number
}

export type Mom2Item = {
  id: number; meeting_id: number; seq: number
  topic?: string | null; description: string; reporter?: string | null
  pic?: string | null; due_date?: string | null; due_flex: boolean
  due_text?: string | null; status: string; remark?: string | null
  carried_from_id?: number | null
  created_at?: string; updated_at?: string
}

export type Mom2Next = {
  period: string; week?: number | null; meeting_date: string
  source_meeting_id?: number | null; source_period?: string | null
}

export async function fetchMom2Meetings(status?: string): Promise<{ data: Mom2Meeting[] }> {
  const r = await api.get('/v1/mom2/meetings', { params: { status } })
  return r.data
}
export async function fetchMom2Next(): Promise<{ data: Mom2Next }> {
  const r = await api.get('/v1/mom2/next')
  return r.data
}
export async function createMom2Meeting(body: { period: string; meeting_date: string; participants?: string; carry: boolean; source_meeting_id?: number }) {
  const r = await api.post('/v1/mom2/meetings', body)
  return r.data as { id: number }
}
export async function fetchMom2Meeting(id: number): Promise<Mom2Meeting & { items: Mom2Item[] }> {
  const r = await api.get(`/v1/mom2/meetings/${id}`)
  return r.data
}
export async function patchMom2Meeting(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/mom2/meetings/${id}`, body)
  return r.data
}
export async function deleteMom2Meeting(id: number) {
  const r = await api.delete(`/v1/mom2/meetings/${id}`)
  return r.data
}
export async function carryMom2(mid: number) {
  const r = await api.post(`/v1/mom2/meetings/${mid}/carry`)
  return r.data as { ok: boolean; carried: number }
}
export async function addMom2Item(meetingId: number, body: Partial<Mom2Item> & { description: string }) {
  const r = await api.post(`/v1/mom2/meetings/${meetingId}/items`, body)
  return r.data as { id: number }
}
export async function patchMom2Item(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/mom2/items/${id}`, body)
  return r.data
}
export async function deleteMom2Item(id: number) {
  const r = await api.delete(`/v1/mom2/items/${id}`)
  return r.data
}
export async function importMom2Xlsx(file: File): Promise<{ meeting_id: number; period: string; imported: number; warnings: string[] }> {
  const form = new FormData()
  form.append('file', file)
  const r = await api.post('/v1/mom2/import', form)
  return r.data
}
export async function exportMom2Xlsx(id: number, period: string) {
  const r = await api.get(`/v1/mom2/meetings/${id}/export`, { responseType: 'blob' })
  const url = URL.createObjectURL(r.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `MOM SPEX PUMP ${period}.xlsx`
  a.click()
  URL.revokeObjectURL(url)
}
// ─── Riwayat (Issue Tracking) ──────────────────────────

export type RiwayatIssue = {
  id: number; title: string; cn?: string | null; category: string; status: string
  start_date: string; end_date?: string | null; description?: string | null
  created_by?: string | null; created_at?: string; updated_at?: string
  progress_count?: number; open_parts?: number
  last_progress?: string | null; last_progress_date?: string | null
  last_progress_by?: string | null
}

export type RiwayatProgress = {
  id: number; issue_id: number; seq: number; log_date: string
  description: string; part_required: boolean
  created_by?: string | null; created_at?: string; updated_at?: string
}

export type RiwayatPart = {
  id: number; issue_id: number; part_name: string; qty: number
  status: string; eta?: string | null; notes?: string | null
  created_at?: string; updated_at?: string
}

export async function fetchRiwayatIssues(status?: string, category?: string, cn?: string): Promise<{ data: RiwayatIssue[] }> {
  const r = await api.get('/v1/riwayat/issues', { params: { status, category, cn } })
  return r.data
}
export async function createRiwayatIssue(body: Record<string, unknown>) {
  const r = await api.post('/v1/riwayat/issues', body)
  return r.data
}
export async function fetchRiwayatIssue(id: number): Promise<RiwayatIssue & { progress: RiwayatProgress[]; parts: RiwayatPart[] }> {
  const r = await api.get(`/v1/riwayat/issues/${id}`)
  return r.data
}
export async function patchRiwayatIssue(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/riwayat/issues/${id}`, body)
  return r.data
}
export async function deleteRiwayatIssue(id: number) {
  const r = await api.delete(`/v1/riwayat/issues/${id}`)
  return r.data
}
export async function addRiwayatProgress(issueId: number, body: { description: string; part_required: boolean; log_date?: string }) {
  const r = await api.post(`/v1/riwayat/issues/${issueId}/progress`, body)
  return r.data
}
export async function patchRiwayatProgress(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/riwayat/progress/${id}`, body)
  return r.data
}
export async function deleteRiwayatProgress(id: number) {
  const r = await api.delete(`/v1/riwayat/progress/${id}`)
  return r.data
}
export async function addRiwayatPart(issueId: number, body: Record<string, unknown>) {
  const r = await api.post(`/v1/riwayat/issues/${issueId}/parts`, body)
  return r.data
}
export async function patchRiwayatPart(id: number, body: Record<string, unknown>) {
  const r = await api.patch(`/v1/riwayat/parts/${id}`, body)
  return r.data
}
export async function deleteRiwayatPart(id: number) {
  const r = await api.delete(`/v1/riwayat/parts/${id}`)
  return r.data
}

// ─── Parts by Progress ───────────────────────────────
export async function addRiwayatPartToProgress(pid: number, body: {
  part_name: string; qty: number; status: string; eta?: string | null; notes?: string | null
}) {
  const r = await api.post(`/v1/riwayat/progress/${pid}/parts`, body)
  return r.data as { id: number }
}
export async function fetchRiwayatPartsByProgress(pid: number) {
  const r = await api.get(`/v1/riwayat/progress/${pid}/parts`)
  return r.data.data as {
    id: number; part_name: string; qty: number; status: string;
    eta: string | null; notes: string | null; created_at: string; updated_at: string
  }[]
}
export async function fetchRiwayatProgressPhotos(pid: number) {
  const r = await api.get(`/v1/riwayat/progress/${pid}/photos`)
  return r.data.data as { id: number; orig_name: string; content_type: string | null; size: number; notes: string | null; created_at: string }[]
}
export async function addRiwayatProgressPhotos(pid: number, files: File[], notesList?: string[]) {
  const fd = new FormData()
  files.forEach((f, i) => {
    fd.append('files', f)
    if (notesList && notesList[i] !== undefined) fd.append('notes', notesList[i])
  })
  const r = await api.post(`/v1/riwayat/progress/${pid}/photos`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return r.data
}
export async function deleteRiwayatProgressPhoto(pid: number, phid: number) {
  const r = await api.delete(`/v1/riwayat/progress/${pid}/photos/${phid}`)
  return r.data
}
export async function patchProgressPhotoNotes(pid: number, phid: number, notes: string | null) {
  const r = await api.patch(`/v1/riwayat/progress/${pid}/photos/${phid}/notes`, { notes })
  return r.data
}
export function riwayatProgressPhotoUrl(pid: number, phid: number) {
  return `/api/v1/riwayat/progress/${pid}/photos/${phid}?token=${localStorage.getItem('mte_token') ?? ''}`
}

// ─── Part Photos (evidence per part) ──────────────────
export async function fetchRiwayatPartPhotos(ptid: number) {
  const r = await api.get(`/v1/riwayat/parts/${ptid}/photos`)
  return r.data.data as { id: number; orig_name: string; content_type: string | null; size: number; notes: string | null; created_at: string }[]
}
export async function addRiwayatPartPhotos(ptid: number, files: File[], notesList?: string[]) {
  const fd = new FormData()
  files.forEach((f, i) => {
    fd.append('files', f)
    if (notesList && notesList[i] !== undefined) fd.append('notes', notesList[i])
  })
  const r = await api.post(`/v1/riwayat/parts/${ptid}/photos`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return r.data
}
export async function deleteRiwayatPartPhoto(ptid: number, phid: number) {
  const r = await api.delete(`/v1/riwayat/parts/${ptid}/photos/${phid}`)
  return r.data
}
export async function patchPartPhotoNotes(ptid: number, phid: number, notes: string | null) {
  const r = await api.patch(`/v1/riwayat/parts/${ptid}/photos/${phid}/notes`, { notes })
  return r.data
}
export function riwayatPartPhotoUrl(ptid: number, phid: number) {
  return `/api/v1/riwayat/parts/${ptid}/photos/${phid}?token=${localStorage.getItem('mte_token') ?? ''}`
}

export async function deleteMomItem(id: number) {
  const r = await api.delete(`/v1/mom/items/${id}`)
  return r.data
}

// ─── Yazu (checklist inspeksi unit sync dari Google Sheets) ───
export type YazuStats = {
  total_rows: number
  total_units: number
  last_data_waktu: string | null
  last_sync: { started_at: string; finished_at: string; status: string; rows_total: number; rows_upserted: number; error_msg: string | null } | null
}
export type YazuPivot = {
  year: number
  month: number
  days_in_month: number
  units: string[]
  cells: Record<string, Record<number, number | null>>
}
export type YazuRaw = {
  id: number; waktu: string; id_unit: string; nama: string | null; nrp: string | null
  lokasi: string | null; hm: number | null; layak_operasi: string | null
  user_field: string | null; akurasi: number | null; link_lokasi: string | null
  coment: string | null; apar: string | null
  temuan_status: string | null; pic: string | null; pic_nrp: string | null
  action_comment: string | null
}

export async function syncYazu() {
  const r = await api.post(`/v1/yazu-lighting/sync`)
  return r.data
}
export async function fetchYazuStats(): Promise<YazuStats> {
  const r = await api.get(`/v1/yazu-lighting/stats`)
  return r.data
}
export async function fetchYazuUnits(): Promise<string[]> {
  const r = await api.get(`/v1/yazu-lighting/units`)
  return r.data
}
export async function fetchYazuPivot(year?: number, month?: number): Promise<YazuPivot> {
  const r = await api.get(`/v1/yazu-lighting/pivot`, { params: { year, month } })
  return r.data
}
export async function fetchYazuRaw(params: { year?: number; month?: number; id_unit?: string; limit?: number; offset?: number }): Promise<YazuRaw[]> {
  const r = await api.get(`/v1/yazu-lighting/raw`, { params })
  return r.data
}

// ─── Yazu Daily Check (sheet kedua — checklist harian unit) ───
export type YazuDcStats = YazuStats
export type YazuDcPivot = YazuPivot
export type YazuDcRaw = {
  id: number; waktu: string; id_unit: string; nama: string | null; nrp: string | null
  lokasi: string | null; hm: number | null; layak_operasi: string | null
  akurasi: number | null; link_lokasi: string | null
  coment: string | null; apar: string | null
  status_close: string | null; pic_close: string | null; nrp_close: string | null
  tgl_close: string | null; action_comment: string | null
}

export async function syncYazuDc() {
  const r = await api.post(`/v1/yazu-dc-lighting/sync`)
  return r.data
}
export async function fetchYazuDcStats(): Promise<YazuDcStats> {
  const r = await api.get(`/v1/yazu-dc-lighting/stats`)
  return r.data
}
export async function fetchYazuDcPivot(year?: number, month?: number): Promise<YazuDcPivot> {
  const r = await api.get(`/v1/yazu-dc-lighting/pivot`, { params: { year, month } })
  return r.data
}
export async function fetchYazuDcRaw(params: { year?: number; month?: number; id_unit?: string; limit?: number; offset?: number }): Promise<YazuDcRaw[]> {
  const r = await api.get(`/v1/yazu-dc-lighting/raw`, { params })
  return r.data
}

// ─── Yazu Pumping P2H (3 kategori: primer/mhp/booster, satu spreadsheet) ───
export type YazuPumpingPivot = {
  kategori: string
  year: number
  month: number
  days_in_month: number
  units: string[]
  cells: Record<string, Record<number, number | null>>
}
export type YazuPumpingKategoriStat = { rows: number; units: number }
export type YazuPumpingStats = {
  total_rows: number
  total_units: number
  last_data_waktu: string | null
  last_sync: { started_at: string; finished_at: string; status: string; rows_total: number; rows_upserted: number; error_msg: string | null } | null
  per_kategori: Record<string, YazuPumpingKategoriStat>
}

export async function syncYazuPumping() {
  const r = await api.post(`/v1/yazu-pumping/sync`)
  return r.data
}
export async function fetchYazuPumpingStats(): Promise<YazuPumpingStats> {
  const r = await api.get(`/v1/yazu-pumping/stats`)
  return r.data
}
export async function fetchYazuPumpingUnits(kategori?: string): Promise<string[]> {
  const r = await api.get(`/v1/yazu-pumping/units`, { params: { kategori } })
  return r.data
}
export async function fetchYazuPumpingPivot(kategori: string, year?: number, month?: number): Promise<YazuPumpingPivot> {
  const r = await api.get(`/v1/yazu-pumping/pivot`, { params: { kategori, year, month } })
  return r.data
}
export async function fetchYazuPumpingRaw(params: { kategori?: string; year?: number; month?: number; id_unit?: string; limit?: number; offset?: number }): Promise<Record<string, unknown>[]> {
  const r = await api.get(`/v1/yazu-pumping/raw`, { params })
  return r.data
}

// ─── Yazu Pumping Daily Check (3 kategori: primer/mhp/booster) ───
export type YazuPumpingDcPivot = {
  kategori: string
  year: number
  month: number
  days_in_month: number
  units: string[]
  cells: Record<string, Record<number, number | null>>
}
export type YazuPumpingDcKategoriStat = { rows: number; units: number }
export type YazuPumpingDcStats = {
  total_rows: number
  total_units: number
  last_data_waktu: string | null
  last_sync: { started_at: string; finished_at: string; status: string; rows_total: number; rows_upserted: number; error_msg: string | null } | null
  per_kategori: Record<string, YazuPumpingDcKategoriStat>
}

export async function syncYazuPumpingDc() {
  const r = await api.post(`/v1/yazu-pumping-dc/sync`)
  return r.data
}
export async function fetchYazuPumpingDcStats(): Promise<YazuPumpingDcStats> {
  const r = await api.get(`/v1/yazu-pumping-dc/stats`)
  return r.data
}
export async function fetchYazuPumpingDcUnits(kategori?: string): Promise<string[]> {
  const r = await api.get(`/v1/yazu-pumping-dc/units`, { params: { kategori } })
  return r.data
}
export async function fetchYazuPumpingDcPivot(kategori: string, year?: number, month?: number): Promise<YazuPumpingDcPivot> {
  const r = await api.get(`/v1/yazu-pumping-dc/pivot`, { params: { kategori, year, month } })
  return r.data
}
export async function fetchYazuPumpingDcRaw(params: { kategori?: string; year?: number; month?: number; id_unit?: string; limit?: number; offset?: number }): Promise<Record<string, unknown>[]> {
  const r = await api.get(`/v1/yazu-pumping-dc/raw`, { params })
  return r.data
}

// ─── Hourmeter (HM bulanan per unit, sumber upload Excel manual) ───
export type HourmeterStats = {
  periods: { period: string; units: number; values_cnt: number; uploaded_at: string; uploaded_by: string }[]
  logs: { period: string; filename: string; rows_units: number; rows_values: number; status: string; error_msg: string | null; uploaded_by: string; uploaded_at: string }[]
}
export type HourmeterUnit = {
  cn: string
  egi: string | null
  opening: number | null
  vals: Record<string, number>
  last_day: number | null
  final: number | null
  delta: number | null
  /** HM terbaru dari halaman Activity (semua kategori) — null bila tidak ada
   *  atau bila pembacaan Excel sudah lebih baru. Dipakai sebagai "Akhir". */
  act_hm: number | null
  /** Tanggal catatan Activity yang dipakai pada `act_hm` (ISO). */
  act_date: string | null
}
export type HourmeterPivot = {
  period: string
  days_in_month: number
  units: HourmeterUnit[]
}

export async function uploadHourmeter(file: File, year: number, month: number) {
  const form = new FormData()
  form.append('file', file)
  form.append('year', String(year))
  form.append('month', String(month))
  const r = await api.post(`/v1/hourmeter/upload`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}
export async function fetchHourmeterStats(): Promise<HourmeterStats> {
  const r = await api.get(`/v1/hourmeter/stats`)
  return r.data
}
export async function fetchHourmeterPivot(year?: number, month?: number): Promise<HourmeterPivot> {
  const r = await api.get(`/v1/hourmeter/pivot`, { params: { year, month } })
  return r.data
}

/** Ringkasan HM per unit (tab HM Dragflow). */
export type HourmeterSummaryUnit = {
  cn: string
  egi: string | null
  /** Pembacaan HM RFU terakhir lintas periode (fallback opening terakhir). */
  hm_last: number | null
  /** Waktu pembacaan tercatat di DB (ISO) — null bila hanya opening. */
  hm_at: string | null
  /** Tanggal pembacaan RFU terakhir (YYYY-MM-DD) — null bila hanya opening. */
  hm_date: string | null
  /** HM Daily Check terbaru dari Activity → tab DC Dragflow. */
  dc_hm: number | null
  /** Tanggal HM DC terbaru (YYYY-MM-DD) — null bila belum ada DC. */
  dc_date: string | null
  /** Lifetime: HM DC (Daily Check terbaru) − HM Last RFU. */
  lifetime: number | null
}
export type HourmeterSummary = {
  units: HourmeterSummaryUnit[]
}
export async function fetchHourmeterSummary(): Promise<HourmeterSummary> {
  // Tanpa parameter bulan/tahun: ringkasan selalu kondisi terakhir dari DB.
  const r = await api.get(`/v1/hourmeter/summary`)
  return r.data
}

/** Input cepat HM: simpan baris {cn, hm} pada satu tanggal (YYYY-MM-DD). */
export type HourmeterQuickRow = { cn: string; hm: number | null }
export type HourmeterQuickItem = {
  cn: string
  hm: number | null
  status: 'saved' | 'invalid'
  warning: string | null
}
export type HourmeterQuickResult = {
  ok: boolean
  period: string
  date: string
  day: number
  saved: number
  warned: number
  results: HourmeterQuickItem[]
}
export async function saveHourmeterQuick(date: string, rows: HourmeterQuickRow[]): Promise<HourmeterQuickResult> {
  const r = await api.post(`/v1/hourmeter/quick-input`, { date, rows })
  return r.data
}

/** Hapus satu pembacaan HM (koreksi salah input RFU): cn + tanggal pembacaan. */
export type HourmeterDeleteResult = {
  ok: boolean
  cn: string
  period: string
  date: string
  deleted: number
}
export async function deleteHourmeterReading(cn: string, date: string): Promise<HourmeterDeleteResult> {
  const r = await api.post(`/v1/hourmeter/delete-reading`, { cn, date })
  return r.data
}

/** Riwayat pembacaan HM RFU satu unit (menu "+ HM RFU"), terbaru lebih dulu. */
export type HourmeterHistoryReading = {
  cn: string
  /** Tanggal pembacaan (YYYY-MM-DD). */
  date: string | null
  period: string
  day: number
  hm: number | null
  /** Waktu nilai itu tersimpan di database (ISO). */
  hm_at: string | null
}
export type HourmeterHistory = {
  cn: string
  readings: HourmeterHistoryReading[]
  count: number
}
export async function fetchHourmeterHistory(cn: string, limit = 50): Promise<HourmeterHistory> {
  const r = await api.get(`/v1/hourmeter/history`, { params: { cn, limit } })
  return r.data
}

// ─── Ewacs Performance ────────────────────────────
export type EwacsKpi = {
  pa: number; scm_dur: number; usm_dur: number; scm_pct: number; usm_pct: number
  unit_count: number; day_count: number; total_downtime: number
}
export type EwacsTrend = {
  tanggal: string; scm_dur: number; usm_dur: number; pa: number
}
export type EwacsDetail = {
  id: number; tanggal: string; crew: string | null; cn: string; egi: string | null
  trouble_desc: string | null; shift: string | null; kode: string; wo: string | null
  lokasi: string | null; start_bd: string | null; mekanik_datang: string | null
  rfu: string | null; operator_datang: string | null; durasi: number
  hm_start: number | null; hm_rfu_mek: number | null; hm_rfu_opt: number | null
  gl_plant: string | null; mekanik: string | null; action: string | null
  id_lastupdate: string | null
}
export type EwacsFilters = { egi: string[]; crew: string[]; cn: string[] }

export type EwacsImportResult = {
  inserted: number
  updated: number
  deleted: number
  skipped: number
  duplicates: number
  total_rows: number
}

export async function importEwacsCsv(file: File): Promise<EwacsImportResult> {
  const form = new FormData()
  form.append('file', file)
  const r = await api.post(`/v1/ewacs/import`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}
export async function fetchEwacsFilters(): Promise<EwacsFilters> {
  const r = await api.get(`/v1/ewacs/filters`)
  return r.data
}
export async function fetchEwacsKpi(params: { start?: string; end?: string; egi?: string; crew?: string; cn?: string }): Promise<EwacsKpi> {
  const r = await api.get(`/v1/ewacs/kpi`, { params })
  return r.data
}
export async function fetchEwacsTrend(params: { start?: string; end?: string; egi?: string; crew?: string; cn?: string }): Promise<EwacsTrend[]> {
  const r = await api.get(`/v1/ewacs/trend`, { params })
  return r.data
}
export async function fetchEwacsDetail(params: { start?: string; end?: string; egi?: string; crew?: string; cn?: string; kode?: string; limit?: number; offset?: number }): Promise<EwacsDetail[]> {
  const r = await api.get(`/v1/ewacs/detail`, { params })
  return r.data
}

// --- Suggestion System (SS) ---------------------------------------------
export type SsBasis = 'menilai' | 'laporan'

export type SsParams = {
  date_basis?: SsBasis
  start?: string
  end?: string
  dept?: string
  kategori?: string
  grade?: string
  status?: string
  tahap?: 'outstanding' | 'approved'
  search?: string
}

export type SsKpi = {
  total: number
  reward: number
  manfaat: number
  manfaat_rows: number
  pencetus: number
  avg_per_pencetus: number
  grade_a: number
  grade_ab: number
  grade_f: number
  outstanding: number
  pending: number
}

export type SsTrend = { period: string; laporan: number; menilai: number }

/** EIICTM — Employee Innovation Involvement Coverage Through Manpower. */
export type SsEiictmMonth = {
  periode: string
  manpower: number
  general_crew: number
  assessed: number
  involved: number
  pct: number
}

export type SsEiictm = {
  /** pembilang / penyebut x 100; rata-rata tertimbang bila >1 bulan */
  pct: number
  involved: number
  assessed: number
  general_crew: number
  involved_avg: number
  assessed_avg: number
  month_count: number
  first: string | null
  last: string | null
  months: SsEiictmMonth[]
}
export type SsBreak = { label: string; total: number; reward: number }

/** Top 10 NRP dengan judul SS terbanyak pada rentang filter (Tanggal Laporan). */
export type SsTopNrp = { key: string; nama: string | null; total: number; approved: number; menunggu: number }
export type SsTopNrpResp = {
  total_nrp: number
  total_ss: number
  month_lo: string | null
  month_hi: string | null
  data: SsTopNrp[]
}

export type SsFilters = {
  dept: string[]
  kategori: string[]
  grade: string[]
  status: string[]
  status_ss: string[]
  outstanding: number
  approved: number
  min_menilai: string | null
  max_menilai: string | null
  min_laporan: string | null
  max_laporan: string | null
  total: number
}

export type SsRecord = {
  id: number
  no_ss: string
  tgl_laporan: string | null
  judul: string | null
  pencetus: string | null
  nrp: string | null
  dept: string | null
  distrik: string | null
  divisi: string | null
  management: string | null
  status_ss: string | null
  outstanding: boolean
  manfaat_fin: number | null
  tgl_menilai: string | null
  dinilai_oleh: string | null
  grade: string | null
  kualitas: string | null
  kategori: string | null
  kategori_norm: string | null
  reward: number
  status_karyawan: string | null
}

export type SsRecordPage = {
  total: number
  page: number
  page_size: number
  data: SsRecord[]
}

export type SsImportStart = { import_id: string; status: string; files: number }
export type SsImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: {
    inserted?: number
    updated?: number
    duplicates?: number
    skipped?: number
    skipped_dept?: number
    dept_filter?: string[]
    closed?: number
    outstanding?: number
    now_approved?: number
    total_rows?: number
    files?: string[]
    errors?: unknown[]
    error?: string
  } | null
}

export async function importSsXlsx(files: File[]): Promise<SsImportStart> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/ss/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchSsImportStatus(id: string): Promise<SsImportStatus> {
  const r = await api.get(`/v1/ss/import/${id}`)
  return r.data
}

export async function fetchSsFilters(): Promise<SsFilters> {
  const r = await api.get('/v1/ss/filters')
  return r.data
}

export async function fetchSsKpi(params: SsParams): Promise<SsKpi> {
  const r = await api.get('/v1/ss/kpi', { params })
  return r.data
}

export async function fetchSsTrend(params: SsParams & { granularity?: 'day' | 'month' | 'year' }): Promise<SsTrend[]> {
  const r = await api.get('/v1/ss/trend', { params })
  return r.data
}

export async function fetchSsEiictm(params: SsParams): Promise<SsEiictm> {
  const r = await api.get('/v1/ss/eiictm', { params })
  return r.data
}

/** Target SS per Crew (1 NRP = target SS per NRP) vs aktual. */
export type SsTargetCrewRow = {
  crew: string
  manpower: number
  target: number
  aktual: number
}

export type SsTargetCrew = {
  multiplier: number
  month_count: number
  total_target: number
  total_aktual: number
  /** Judul SS sudah approved (grade terisi). */
  approved: number
  /** Judul SS masih menunggu penilaian (outstanding). */
  menunggu: number
  /** Menunggu penilaian oleh PM. */
  pm: number
  /** Menunggu penilaian oleh Dept Head. */
  dept_head: number
  /** Menunggu penilaian oleh SH / GL. */
  sh_gl: number
  /** Lainnya (INPUT PENILAIAN, SS REVISI, dsb.). */
  lainnya: number
  /** Breakdown menunggu per nilai management (penilai). */
  status_ss_breakdown: { management: string; jumlah: number }[]
  last_update?: string | null
  data: SsTargetCrewRow[]
}

export async function fetchSsTargetCrew(params: SsParams): Promise<SsTargetCrew> {
  const r = await api.get('/v1/ss/target-crew', { params })
  return r.data
}

export async function fetchSsBreakdown(params: SsParams & { by: 'grade' | 'kategori' | 'dept' | 'status' | 'kualitas' }): Promise<SsBreak[]> {
  const r = await api.get('/v1/ss/breakdown', { params })
  return r.data
}

export async function fetchSsTop(params: SsParams & { by: 'pencetus' | 'penilai'; limit?: number }): Promise<{ key: string; nama: string; total: number; reward: number }[]> {
  const r = await api.get('/v1/ss/top', { params })
  return r.data
}

export async function fetchSsTopNrp(params: SsParams): Promise<SsTopNrpResp> {
  const r = await api.get('/v1/ss/top-nrp', { params })
  return r.data
}

export async function fetchSsRecords(params: SsParams & { page?: number; page_size?: number; sort?: string; dir?: 'asc' | 'desc' }): Promise<SsRecordPage> {
  const r = await api.get('/v1/ss/records', { params })
  return r.data
}

export type SsCrewDailyMonth = {
  /** YYYY-MM */
  month: string
  days: number
  crews: { crew: string; members: { nrp: string; nama: string; days: number[]; total: number }[] }[]
  totals: { days: number[]; total: number }
}

/** Jumlah SS per crew per hari (Tanggal Laporan), satu blok per bulan. */
export type SsStaffDailyMonth = {
  /** YYYY-MM */
  month: string
  days: number
  positions: { status: string; members: { crew: string | null; nrp: string; nama: string; days: number[]; total: number }[] }[]
  /** Daftar crew yang terlibat di bulan ini, untuk filter. */
  crews: string[]
  totals: { days: number[]; total: number }
}

export async function fetchSsStaffDaily(params: Record<string, any>): Promise<{ months: SsStaffDailyMonth[] }> {
  const r = await api.get('/v1/ss/staff-daily', { params })
  return r.data
}

export async function fetchSsCrewDaily(params: SsParams): Promise<{ months: SsCrewDailyMonth[] }> {
  const r = await api.get('/v1/ss/crew-daily', { params })
  return r.data
}

export async function exportSsCsv(params: SsParams): Promise<void> {
  const r = await api.get('/v1/ss/export', { params, responseType: 'blob' })
  const url = URL.createObjectURL(r.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ss_report_${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// ─── SS AB (Grade A & B approved per tahun) ───────────
export type SsAbKpi = {
  total: number
  grade_a: number
  grade_b: number
  reward: number
  manfaat: number
  pencetus: number
}

export type SsAbMonth = {
  month: number
  total: number
  a: number
  b: number
  reward: number
}

export type SsAbDept = { dept: string; total: number; a: number; b: number }

export type SsAbRecord = {
  no_ss: string
  judul: string | null
  pencetus: string | null
  nrp: string | null
  dept: string | null
  grade: string | null
  kualitas: string | null
  reward: number
  manfaat_fin: number | null
  tgl_laporan: string | null
  tgl_menilai: string | null
  dinilai_oleh: string | null
}

export type SsAbResp = {
  year: number
  start: string
  end: string
  kpi: SsAbKpi
  calendar: SsAbMonth[]
  by_dept: SsAbDept[]
  records: SsAbRecord[]
  /** SS outstanding (waiting approval) atas nama manajemen terpilih. */
  waiting: SsAbWaiting[]
  waiting_managers: string[]
  waiting_per_manager: { manager: string; total: number }[]
  years: number[]
}

export type SsAbWaiting = {
  no_ss: string
  tgl_laporan: string | null
  judul: string | null
  pencetus: string | null
  nrp: string | null
  dept: string | null
  distrik: string | null
  management: string | null
  status_ss: string | null
  outstanding_at: string | null
}

export async function fetchSsAb(year?: number): Promise<SsAbResp> {
  const r = await api.get('/v1/ss/ab', { params: year ? { year } : undefined })
  return r.data
}

export async function exportSsAbCsv(year?: number): Promise<void> {
  const r = await api.get('/v1/ss/ab/export', {
    params: year ? { year } : undefined,
    responseType: 'blob',
  })
  const url = URL.createObjectURL(r.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ss_ab_${year ? year : new Date().getFullYear()}_${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export async function exportSsAbWaitingCsv(): Promise<void> {
  const r = await api.get('/v1/ss/ab/export-waiting', { responseType: 'blob' })
  const url = URL.createObjectURL(r.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `ss_waiting_pm_${new Date().toISOString().slice(0, 10)}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

// --- Proker (program kerja) ----------------------------------------------
export type ProkerStatus = 'DONE' | 'PLAN' | 'LATE' | 'MISSED'

export type ProkerUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  /* di API selalu 'CAT' karena menu ini khusus engine Caterpillar */
  engine_merk: string | null
  engine_model: string | null
  hm_now: number | null
  aktif: boolean
}

export type ProkerUnit = Omit<ProkerUnitRow, 'aktif'> & {
  exec_count: number
  done_count: number
  last_date: string | null
  last_hm: number | null
}

export type ProkerExecution = {
  id: number
  cn: string
  period: string
  period_year: number | null
  period_seq: number | null
  hm: number | null
  service_date: string | null
  mekanik: string | null
  status: ProkerStatus
}

export type ProkerDetail = {
  unit: ProkerUnitRow
  executions: ProkerExecution[]
  stats: {
    total: number
    done: number
    plan: number
    missed: number
    last_date: string | null
    last_hm: number | null
    interval: number
    due_hm: number | null
    sisa_hm: number | null
  }
}

export type ProkerStats = {
  units: number
  total: number
  done: number
  plan: number
  late: number
  missed: number
  unit_done: number
  last_date: string | null
  this_year: number
  year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerFilters = {
  product: string[]
  model: string[]
  type: string[]
  engine: string[]
  years: number[]
  min_date: string | null
  max_date: string | null
  min_year: number | null
  max_year: number | null
}

export type ProkerUnitPage = {
  total: number
  page: number
  page_size: number
  /* jumlah unit berstatus DONE & belum pernah DONE pada filter aktif */
  executed_units?: number
  not_executed_units?: number
  data: ProkerUnit[]
}

export type ProkerImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: {
    units?: number
    cat_units?: number
    inserted?: number
    updated?: number
    duplicates?: number
    non_cat?: number
    total_rows?: number
    files?: string[]
    errors?: unknown[]
    error?: string
  } | null
}

export async function fetchProkerStats(): Promise<ProkerStats> {
  const r = await api.get('/v1/proker/stats')
  return r.data
}

export async function fetchProkerFilters(): Promise<ProkerFilters> {
  const r = await api.get('/v1/proker/filters')
  return r.data
}

export async function fetchProkerUnits(params: {
  search?: string; product?: string; model?: string; engine?: string
  executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerUnitPage> {
  const r = await api.get('/v1/proker/units', { params })
  return r.data
}

export async function fetchProkerUnit(cn: string): Promise<ProkerDetail> {
  const r = await api.get(`/v1/proker/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function createProkerUnit(body: Partial<ProkerUnitRow>): Promise<ProkerUnitRow> {
  const r = await api.post('/v1/proker/units', body)
  return r.data
}

export async function updateProkerUnit(cn: string, body: Partial<ProkerUnitRow>): Promise<ProkerUnitRow> {
  const r = await api.patch(`/v1/proker/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  mekanik?: string | null
  status?: ProkerStatus
}

export async function createProkerExecution(cn: string, body: ProkerExecInput): Promise<ProkerExecution> {
  const r = await api.post(`/v1/proker/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerExecution(id: number, body: ProkerExecInput): Promise<ProkerExecution> {
  const r = await api.patch(`/v1/proker/executions/${id}`, body)
  return r.data
}

export async function deleteProkerExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker/executions/${id}`)
}

export async function importProkerXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker/import/${id}`)
  return r.data
}

export type RefreshHmResult = {
  updated: number
  unchanged: number
  not_found: number
  details: { cn: string; before: number | null; hm_now: number | null; source: string; changed: boolean }[]
}

export async function refreshProkerHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker/refresh-hm')
  return r.data
}
export async function refreshBoosterHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/booster/refresh-hm')
  return r.data
}
export async function refreshInjectorHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/injector/refresh-hm')
  return r.data
}
export async function refreshThermostatHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/thermostat/refresh-hm')
  return r.data
}


// --- Proker GMC Panel Booster --------------------------------------------
export type ProkerPanelUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
}

export type ProkerPanelUnit = ProkerPanelUnitRow & {
  exec_count: number
  done_count: number
  last_date: string | null
  last_hm: number | null
}

export type ProkerPanelExecution = {
  id: number
  cn: string
  period: string
  period_year: number | null
  period_seq: number | null
  hm: number | null
  service_date: string | null
  mekanik: string | null
  status: ProkerStatus
}

export type ProkerPanelDetail = {
  unit: ProkerPanelUnitRow
  executions: ProkerPanelExecution[]
  stats: {
    total: number
    done: number
    plan: number
    missed: number
    last_date: string | null
    last_hm: number | null
    interval: number
    due_hm: number | null
    sisa_hm: number | null
  }
}

export type ProkerPanelStats = {
  units: number
  total: number
  done: number
  plan: number
  late: number
  missed: number
  unit_done: number
  last_date: string | null
  this_year: number
  year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerPanelFilters = {
  product: string[]
  model: string[]
  type: string[]
  years: number[]
  min_date: string | null
  max_date: string | null
  min_year: number | null
  max_year: number | null
}

export type ProkerPanelUnitPage = {
  total: number
  page: number
  page_size: number
  /* jumlah unit status DONE & belum pernah DONE pada filter aktif */
  executed_units?: number
  not_executed_units?: number
  data: ProkerPanelUnit[]
}

export async function fetchProkerPanelStats(): Promise<ProkerPanelStats> {
  const r = await api.get('/v1/proker-panel/stats')
  return r.data
}

export async function fetchProkerPanelFilters(): Promise<ProkerPanelFilters> {
  const r = await api.get('/v1/proker-panel/filters')
  return r.data
}

export async function fetchProkerPanelUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerPanelUnitPage> {
  const r = await api.get('/v1/proker-panel/units', { params })
  return r.data
}

export async function fetchProkerPanelUnit(cn: string): Promise<ProkerPanelDetail> {
  const r = await api.get(`/v1/proker-panel/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerPanelUnit(cn: string, body: Partial<ProkerPanelUnitRow>): Promise<ProkerPanelUnitRow> {
  const r = await api.patch(`/v1/proker-panel/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerPanelExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  mekanik?: string | null
  status?: ProkerStatus
}

export async function createProkerPanelExecution(cn: string, body: ProkerPanelExecInput): Promise<ProkerPanelExecution> {
  const r = await api.post(`/v1/proker-panel/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerPanelExecution(id: number, body: ProkerPanelExecInput): Promise<ProkerPanelExecution> {
  const r = await api.patch(`/v1/proker-panel/executions/${id}`, body)
  return r.data
}

export async function deleteProkerPanelExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-panel/executions/${id}`)
}

export async function importProkerPanelXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-panel/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerPanelImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-panel/import/${id}`)
  return r.data
}

export async function refreshProkerPanelHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-panel/refresh-hm')
  return r.data
}


// --- Proker Gen Repair Exhaust Primer -------------------------------------
export type ProkerExhaustUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
}

export type ProkerExhaustUnit = ProkerExhaustUnitRow & {
  exec_count: number
  done_count: number
  last_date: string | null
  last_hm: number | null
}

export type ProkerExhaustExecution = {
  id: number
  cn: string
  period: string
  period_year: number | null
  work_type: string
  hm: number | null
  service_date: string | null
  remark: string | null
  status: ProkerStatus
}

export type ProkerExhaustDetail = {
  unit: ProkerExhaustUnitRow
  executions: ProkerExhaustExecution[]
  stats: {
    total: number
    done: number
    plan: number
    missed: number
    last_date: string | null
    last_hm: number | null
    interval: number
    due_hm: number | null
    sisa_hm: number | null
  }
}

export type ProkerExhaustStats = {
  units: number
  total: number
  done: number
  plan: number
  late: number
  missed: number
  unit_done: number
  last_date: string | null
  this_year: number
  year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerExhaustFilters = {
  product: string[]
  model: string[]
  type: string[]
  work_types: string[]
  years: number[]
  min_date: string | null
  max_date: string | null
  min_year: number | null
  max_year: number | null
}

export type ProkerExhaustUnitPage = {
  total: number
  page: number
  page_size: number
  executed_units?: number
  not_executed_units?: number
  data: ProkerExhaustUnit[]
}

export async function fetchProkerExhaustStats(): Promise<ProkerExhaustStats> {
  const r = await api.get('/v1/proker-exhaust/stats')
  return r.data
}

export async function fetchProkerExhaustFilters(): Promise<ProkerExhaustFilters> {
  const r = await api.get('/v1/proker-exhaust/filters')
  return r.data
}

export async function fetchProkerExhaustUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerExhaustUnitPage> {
  const r = await api.get('/v1/proker-exhaust/units', { params })
  return r.data
}

export async function fetchProkerExhaustUnit(cn: string): Promise<ProkerExhaustDetail> {
  const r = await api.get(`/v1/proker-exhaust/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerExhaustUnit(cn: string, body: Partial<ProkerExhaustUnitRow>): Promise<ProkerExhaustUnitRow> {
  const r = await api.patch(`/v1/proker-exhaust/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerExhaustExecInput = {
  period?: string
  work_type?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerStatus
}

export async function createProkerExhaustExecution(cn: string, body: ProkerExhaustExecInput): Promise<ProkerExhaustExecution> {
  const r = await api.post(`/v1/proker-exhaust/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerExhaustExecution(id: number, body: ProkerExhaustExecInput): Promise<ProkerExhaustExecution> {
  const r = await api.patch(`/v1/proker-exhaust/executions/${id}`, body)
  return r.data
}

export async function deleteProkerExhaustExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-exhaust/executions/${id}`)
}

export async function importProkerExhaustXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-exhaust/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerExhaustImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-exhaust/import/${id}`)
  return r.data
}

export async function refreshProkerExhaustHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-exhaust/refresh-hm')
  return r.data
}


// --- Proker Gen Repair Exhaust Primer Mitsura ------------------------------
export type ProkerExhaustMitsStatus = 'DONE' | 'PLAN' | 'MISSED' | 'NA' | 'NOTE'

export type ProkerExhaustMitsUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
}

export type ProkerExhaustMitsUnit = ProkerExhaustMitsUnitRow & {
  exec_count: number
  done_count: number
  last_date: string | null
  last_hm: number | null
}

export type ProkerExhaustMitsExecution = {
  id: number
  cn: string
  period: string
  period_year: number | null
  work_type: string
  hm: number | null
  service_date: string | null
  remark: string | null
  status: ProkerExhaustMitsStatus
}

export type ProkerExhaustMitsDetail = {
  unit: ProkerExhaustMitsUnitRow
  executions: ProkerExhaustMitsExecution[]
  stats: {
    total: number
    done: number
    plan: number
    missed: number
    last_date: string | null
    last_hm: number | null
    interval: number
    due_hm: number | null
    sisa_hm: number | null
  }
}

export type ProkerExhaustMitsStats = {
  units: number
  total: number
  done: number
  plan: number
  missed: number
  na: number
  note: number
  unit_done: number
  last_date: string | null
  this_year: number
  year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerExhaustMitsFilters = {
  product: string[]
  model: string[]
  type: string[]
  work_types: string[]
  years: number[]
  min_date: string | null
  max_date: string | null
  min_year: number | null
  max_year: number | null
}

export type ProkerExhaustMitsUnitPage = {
  total: number
  page: number
  page_size: number
  executed_units?: number
  not_executed_units?: number
  data: ProkerExhaustMitsUnit[]
}

export async function fetchProkerExhaustMitsStats(): Promise<ProkerExhaustMitsStats> {
  const r = await api.get('/v1/proker-exhaust-mits/stats')
  return r.data
}

export async function fetchProkerExhaustMitsFilters(): Promise<ProkerExhaustMitsFilters> {
  const r = await api.get('/v1/proker-exhaust-mits/filters')
  return r.data
}

export async function fetchProkerExhaustMitsUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerExhaustMitsUnitPage> {
  const r = await api.get('/v1/proker-exhaust-mits/units', { params })
  return r.data
}

export async function fetchProkerExhaustMitsUnit(cn: string): Promise<ProkerExhaustMitsDetail> {
  const r = await api.get(`/v1/proker-exhaust-mits/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerExhaustMitsUnit(cn: string, body: Partial<ProkerExhaustMitsUnitRow>): Promise<ProkerExhaustMitsUnitRow> {
  const r = await api.patch(`/v1/proker-exhaust-mits/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerExhaustMitsExecInput = {
  period?: string
  work_type?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerExhaustMitsStatus
}

export async function createProkerExhaustMitsExecution(cn: string, body: ProkerExhaustMitsExecInput): Promise<ProkerExhaustMitsExecution> {
  const r = await api.post(`/v1/proker-exhaust-mits/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerExhaustMitsExecution(id: number, body: ProkerExhaustMitsExecInput): Promise<ProkerExhaustMitsExecution> {
  const r = await api.patch(`/v1/proker-exhaust-mits/executions/${id}`, body)
  return r.data
}

export async function deleteProkerExhaustMitsExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-exhaust-mits/executions/${id}`)
}

export async function importProkerExhaustMitsXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-exhaust-mits/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerExhaustMitsImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-exhaust-mits/import/${id}`)
  return r.data
}

export async function refreshProkerExhaustMitsHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-exhaust-mits/refresh-hm')
  return r.data
}


// --- Proker Rebearing Fan Drive Replacement Primer --------------------------
export type ProkerFanRebbStatus = 'DONE' | 'PLAN' | 'MISSED' | 'NA' | 'NOTE'

export type ProkerFanRebbUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null; hm_now: number | null
}

export type ProkerFanRebbUnit = ProkerFanRebbUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerFanRebbExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; status: ProkerFanRebbStatus
}

export type ProkerFanRebbDetail = {
  unit: ProkerFanRebbUnitRow
  executions: ProkerFanRebbExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerFanRebbStats = {
  units: number; total: number; done: number; plan: number; unit_done: number
  last_date: string | null; this_year: number; year: number
}

export type ProkerFanRebbFilters = {
  product: string[]; model: string[]; type: string[]; periods: string[]
  min_date: string | null; max_date: string | null
}

export type ProkerFanRebbUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerFanRebbUnit[]
}

export async function fetchProkerFanRebbStats(): Promise<ProkerFanRebbStats> {
  const r = await api.get('/v1/proker-fandrebb/stats')
  return r.data
}

export async function fetchProkerFanRebbFilters(): Promise<ProkerFanRebbFilters> {
  const r = await api.get('/v1/proker-fandrebb/filters')
  return r.data
}

export async function fetchProkerFanRebbUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerFanRebbUnitPage> {
  const r = await api.get('/v1/proker-fandrebb/units', { params })
  return r.data
}

export async function fetchProkerFanRebbUnit(cn: string): Promise<ProkerFanRebbDetail> {
  const r = await api.get(`/v1/proker-fandrebb/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerFanRebbUnit(cn: string, body: Partial<ProkerFanRebbUnitRow>): Promise<ProkerFanRebbUnitRow> {
  const r = await api.patch(`/v1/proker-fandrebb/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerFanRebbExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerFanRebbStatus
}

export async function createProkerFanRebbExecution(cn: string, body: ProkerFanRebbExecInput): Promise<ProkerFanRebbExecution> {
  const r = await api.post(`/v1/proker-fandrebb/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerFanRebbExecution(id: number, body: ProkerFanRebbExecInput): Promise<ProkerFanRebbExecution> {
  const r = await api.patch(`/v1/proker-fandrebb/executions/${id}`, body)
  return r.data
}

export async function deleteProkerFanRebbExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-fandrebb/executions/${id}`)
}

export async function importProkerFanRebbXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-fandrebb/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerFanRebbImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-fandrebb/import/${id}`)
  return r.data
}

export async function refreshProkerFanRebbHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-fandrebb/refresh-hm')
  return r.data
}


// --- Proker Fan Drive Pompa Primer (Upgrade Pulley) -------------------------
export type ProkerFanPompaStatus = 'DONE' | 'PLAN' | 'MISSED' | 'NA' | 'NOTE'

export type ProkerFanPompaUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null; hm_now: number | null
}

export type ProkerFanPompaUnit = ProkerFanPompaUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerFanPompaExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; wo: string | null; wr: string | null
  status: ProkerFanPompaStatus
}

export type ProkerFanPompaDetail = {
  unit: ProkerFanPompaUnitRow
  executions: ProkerFanPompaExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number | null; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerFanPompaStats = {
  units: number; total: number; done: number; plan: number; unit_done: number
  last_date: string | null; this_year: number; year: number
}

export type ProkerFanPompaFilters = {
  product: string[]; model: string[]; type: string[]; work_types: string[]
  min_date: string | null; max_date: string | null
}

export type ProkerFanPompaUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerFanPompaUnit[]
}

export async function fetchProkerFanPompaStats(): Promise<ProkerFanPompaStats> {
  const r = await api.get('/v1/proker-fanpompa/stats')
  return r.data
}

export async function fetchProkerFanPompaFilters(): Promise<ProkerFanPompaFilters> {
  const r = await api.get('/v1/proker-fanpompa/filters')
  return r.data
}

export async function fetchProkerFanPompaUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerFanPompaUnitPage> {
  const r = await api.get('/v1/proker-fanpompa/units', { params })
  return r.data
}

export async function fetchProkerFanPompaUnit(cn: string): Promise<ProkerFanPompaDetail> {
  const r = await api.get(`/v1/proker-fanpompa/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerFanPompaUnit(cn: string, body: Partial<ProkerFanPompaUnitRow>): Promise<ProkerFanPompaUnitRow> {
  const r = await api.patch(`/v1/proker-fanpompa/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerFanPompaExecInput = {
  period?: string
  work_type?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  wo?: string | null
  wr?: string | null
  status?: ProkerFanPompaStatus
}

export async function createProkerFanPompaExecution(cn: string, body: ProkerFanPompaExecInput): Promise<ProkerFanPompaExecution> {
  const r = await api.post(`/v1/proker-fanpompa/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerFanPompaExecution(id: number, body: ProkerFanPompaExecInput): Promise<ProkerFanPompaExecution> {
  const r = await api.patch(`/v1/proker-fanpompa/executions/${id}`, body)
  return r.data
}

export async function deleteProkerFanPompaExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-fanpompa/executions/${id}`)
}

export async function importProkerFanPompaXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-fanpompa/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerFanPompaImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-fanpompa/import/${id}`)
  return r.data
}

export async function refreshProkerFanPompaHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-fanpompa/refresh-hm')
  return r.data
}


// --- Proker GMC Motor Booster (2.000 jam) -----------------------------------
export type ProkerGmcStatus = 'DONE' | 'PLAN' | 'MISSED' | 'NA' | 'NOTE'

export type ProkerGmcUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null; hm_now: number | null
}

export type ProkerGmcUnit = ProkerGmcUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerGmcExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; status: ProkerGmcStatus
}

export type ProkerGmcDetail = {
  unit: ProkerGmcUnitRow
  executions: ProkerGmcExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerGmcStats = {
  units: number; total: number; done: number; plan: number; unit_done: number
  last_date: string | null; this_year: number; year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerGmcFilters = {
  product: string[]; model: string[]; type: string[]; years: number[]
  min_date: string | null; max_date: string | null
}

export type ProkerGmcUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerGmcUnit[]
}

export async function fetchProkerGmcStats(): Promise<ProkerGmcStats> {
  const r = await api.get('/v1/proker-gmc/stats')
  return r.data
}

export async function fetchProkerGmcFilters(): Promise<ProkerGmcFilters> {
  const r = await api.get('/v1/proker-gmc/filters')
  return r.data
}

export async function fetchProkerGmcUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerGmcUnitPage> {
  const r = await api.get('/v1/proker-gmc/units', { params })
  return r.data
}

export async function fetchProkerGmcUnit(cn: string): Promise<ProkerGmcDetail> {
  const r = await api.get(`/v1/proker-gmc/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerGmcUnit(cn: string, body: Partial<ProkerGmcUnitRow>): Promise<ProkerGmcUnitRow> {
  const r = await api.patch(`/v1/proker-gmc/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerGmcExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerGmcStatus
}

export async function createProkerGmcExecution(cn: string, body: ProkerGmcExecInput): Promise<ProkerGmcExecution> {
  const r = await api.post(`/v1/proker-gmc/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerGmcExecution(id: number, body: ProkerGmcExecInput): Promise<ProkerGmcExecution> {
  const r = await api.patch(`/v1/proker-gmc/executions/${id}`, body)
  return r.data
}

export async function deleteProkerGmcExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-gmc/executions/${id}`)
}

export async function importProkerGmcXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-gmc/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerGmcImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-gmc/import/${id}`)
  return r.data
}

export async function refreshProkerGmcHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-gmc/refresh-hm')
  return r.data
}


// --- Proker Fire Suppression Booster ----------------------------------------
export type ProkerFsBoostStatus = 'DONE' | 'NOT YET' | 'PLAN' | 'NA' | 'NOTE'

export type ProkerFsBoostUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null; hm_now: number | null
}

export type ProkerFsBoostUnit = ProkerFsBoostUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerFsBoostExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; status: ProkerFsBoostStatus
}

export type ProkerFsBoostDetail = {
  unit: ProkerFsBoostUnitRow
  executions: ProkerFsBoostExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number | null; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerFsBoostStats = {
  units: number; total: number; done: number; not_yet: number; unit_done: number
  last_date: string | null; this_year: number; year: number
}

export type ProkerFsBoostFilters = {
  product: string[]; model: string[]; type: string[]
  min_date: string | null; max_date: string | null
}

export type ProkerFsBoostUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerFsBoostUnit[]
}

export async function fetchProkerFsBoostStats(): Promise<ProkerFsBoostStats> {
  const r = await api.get('/v1/proker-fsbooster/stats')
  return r.data
}

export async function fetchProkerFsBoostFilters(): Promise<ProkerFsBoostFilters> {
  const r = await api.get('/v1/proker-fsbooster/filters')
  return r.data
}

export async function fetchProkerFsBoostUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerFsBoostUnitPage> {
  const r = await api.get('/v1/proker-fsbooster/units', { params })
  return r.data
}

export async function fetchProkerFsBoostUnit(cn: string): Promise<ProkerFsBoostDetail> {
  const r = await api.get(`/v1/proker-fsbooster/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerFsBoostUnit(cn: string, body: Partial<ProkerFsBoostUnitRow>): Promise<ProkerFsBoostUnitRow> {
  const r = await api.patch(`/v1/proker-fsbooster/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerFsBoostExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerFsBoostStatus
}

export async function createProkerFsBoostExecution(cn: string, body: ProkerFsBoostExecInput): Promise<ProkerFsBoostExecution> {
  const r = await api.post(`/v1/proker-fsbooster/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerFsBoostExecution(id: number, body: ProkerFsBoostExecInput): Promise<ProkerFsBoostExecution> {
  const r = await api.patch(`/v1/proker-fsbooster/executions/${id}`, body)
  return r.data
}

export async function deleteProkerFsBoostExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-fsbooster/executions/${id}`)
}

export async function importProkerFsBoostXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-fsbooster/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerFsBoostImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-fsbooster/import/${id}`)
  return r.data
}

export async function refreshProkerFsBoostHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-fsbooster/refresh-hm')
  return r.data
}


// --- Proker Fire Suppression Primer -----------------------------------------
export type ProkerFsPrimStatus = 'DONE' | 'NOT YET' | 'PLAN' | 'NA' | 'NOTE'

export type ProkerFsPrimUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null; hm_now: number | null
}

export type ProkerFsPrimUnit = ProkerFsPrimUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerFsPrimExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; status: ProkerFsPrimStatus
}

export type ProkerFsPrimDetail = {
  unit: ProkerFsPrimUnitRow
  executions: ProkerFsPrimExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number | null; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerFsPrimStats = {
  units: number; total: number; done: number; not_yet: number; unit_done: number
  last_date: string | null; this_year: number; year: number
}

export type ProkerFsPrimFilters = {
  product: string[]; model: string[]; type: string[]
  min_date: string | null; max_date: string | null
}

export type ProkerFsPrimUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerFsPrimUnit[]
}

export async function fetchProkerFsPrimStats(): Promise<ProkerFsPrimStats> {
  const r = await api.get('/v1/proker-fsprimer/stats')
  return r.data
}

export async function fetchProkerFsPrimFilters(): Promise<ProkerFsPrimFilters> {
  const r = await api.get('/v1/proker-fsprimer/filters')
  return r.data
}

export async function fetchProkerFsPrimUnits(params: {
  search?: string; product?: string; model?: string; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerFsPrimUnitPage> {
  const r = await api.get('/v1/proker-fsprimer/units', { params })
  return r.data
}

export async function fetchProkerFsPrimUnit(cn: string): Promise<ProkerFsPrimDetail> {
  const r = await api.get(`/v1/proker-fsprimer/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerFsPrimUnit(cn: string, body: Partial<ProkerFsPrimUnitRow>): Promise<ProkerFsPrimUnitRow> {
  const r = await api.patch(`/v1/proker-fsprimer/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerFsPrimExecInput = {
  period?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerFsPrimStatus
}

export async function createProkerFsPrimExecution(cn: string, body: ProkerFsPrimExecInput): Promise<ProkerFsPrimExecution> {
  const r = await api.post(`/v1/proker-fsprimer/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerFsPrimExecution(id: number, body: ProkerFsPrimExecInput): Promise<ProkerFsPrimExecution> {
  const r = await api.patch(`/v1/proker-fsprimer/executions/${id}`, body)
  return r.data
}

export async function deleteProkerFsPrimExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-fsprimer/executions/${id}`)
}

export async function importProkerFsPrimXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-fsprimer/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerFsPrimImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-fsprimer/import/${id}`)
  return r.data
}

export async function refreshProkerFsPrimHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-fsprimer/refresh-hm')
  return r.data
}


// --- Proker General Repair Ponton (EVERY YEAR) ------------------------------
export type ProkerPontonStatus = 'DONE' | 'NOT YET' | 'PLAN' | 'NA' | 'NOTE'

export type ProkerPontonUnitRow = {
  cn: string; no: number | null; unit_model: string | null
  product: string | null; unit_type: string | null
  type_ponton: string | null; type_detail: string | null
  kondisi: string | null; remark: string | null; hm_now: number | null
}

export type ProkerPontonUnit = ProkerPontonUnitRow & {
  exec_count: number; done_count: number; last_date: string | null; last_hm: number | null
}

export type ProkerPontonExecution = {
  id: number; cn: string; period: string; period_year: number | null
  work_type: string; hm: number | null; service_date: string | null
  remark: string | null; status: ProkerPontonStatus
}

export type ProkerPontonDetail = {
  unit: ProkerPontonUnitRow
  executions: ProkerPontonExecution[]
  stats: {
    total: number; done: number; last_date: string | null; last_hm: number | null
    interval: number | null; due_hm: number | null; sisa_hm: number | null
  }
}

export type ProkerPontonStats = {
  units: number; total: number; done: number; not_yet: number; unit_done: number
  last_date: string | null; this_year: number; year: number
  per_year: { year: number; total: number; done: number }[]
}

export type ProkerPontonFilters = {
  product: string[]; model: string[]; type: string[]; ponton: string[]; years: number[]
  min_date: string | null; max_date: string | null
}

export type ProkerPontonUnitPage = {
  total: number; page: number; page_size: number
  executed_units?: number; not_executed_units?: number
  data: ProkerPontonUnit[]
}

export async function fetchProkerPontonStats(): Promise<ProkerPontonStats> {
  const r = await api.get('/v1/proker-ponton/stats')
  return r.data
}

export async function fetchProkerPontonFilters(): Promise<ProkerPontonFilters> {
  const r = await api.get('/v1/proker-ponton/filters')
  return r.data
}

export async function fetchProkerPontonUnits(params: {
  search?: string; product?: string; model?: string; ponton?: string
  executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ProkerPontonUnitPage> {
  const r = await api.get('/v1/proker-ponton/units', { params })
  return r.data
}

export async function fetchProkerPontonUnit(cn: string): Promise<ProkerPontonDetail> {
  const r = await api.get(`/v1/proker-ponton/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function updateProkerPontonUnit(cn: string, body: Partial<ProkerPontonUnitRow>): Promise<ProkerPontonUnitRow> {
  const r = await api.patch(`/v1/proker-ponton/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type ProkerPontonExecInput = {
  period?: string
  work_type?: string
  hm?: number | null
  service_date?: string | null
  remark?: string | null
  status?: ProkerPontonStatus
}

export async function createProkerPontonExecution(cn: string, body: ProkerPontonExecInput): Promise<ProkerPontonExecution> {
  const r = await api.post(`/v1/proker-ponton/units/${encodeURIComponent(cn)}/executions`, body)
  return r.data
}

export async function updateProkerPontonExecution(id: number, body: ProkerPontonExecInput): Promise<ProkerPontonExecution> {
  const r = await api.patch(`/v1/proker-ponton/executions/${id}`, body)
  return r.data
}

export async function deleteProkerPontonExecution(id: number): Promise<void> {
  await api.delete(`/v1/proker-ponton/executions/${id}`)
}

export async function importProkerPontonXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/proker-ponton/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchProkerPontonImportStatus(id: string): Promise<ProkerImportStatus> {
  const r = await api.get(`/v1/proker-ponton/import/${id}`)
  return r.data
}

export async function refreshProkerPontonHm(): Promise<RefreshHmResult> {
  const r = await api.post('/v1/proker-ponton/refresh-hm')
  return r.data
}


// --- Proker Midlife Eng Booster ------------------------------------------
export type BoosterKind = 'OVH' | 'MIDLIFE'

export type BoosterUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
  interval_hm: number
  remarks: string | null
}

export type BoosterUnit = BoosterUnitRow & {
  event_count: number
  /* jumlah event MIDLIFE untuk unit ini (dipakai kolom Status) */
  ml_count?: number
  ovh_hm: number | null
  ovh_date: string | null
  ml_hm: number | null
  ml_date: string | null
  last_hm: number | null
  last_kind: BoosterKind | null
  last_date: string | null
  next_plan_hm: number
  hours_to_go: number | null
  lifetime_eg: number | null
  lifetime_mid: number | null
}

export type BoosterEvent = {
  id: number
  cn: string
  kind: BoosterKind
  hm: number
  service_date: string | null
  note: string | null
}

export type BoosterDetail = {
  unit: BoosterUnit
  events: BoosterEvent[]
  stats: {
    events: number
    ovh: number
    midlife: number
    hm_now: number | null
    interval_hm: number
    last_hm: number | null
    last_kind: BoosterKind | null
    last_date: string | null
    next_plan_hm: number
    hours_to_go: number | null
    lifetime_eg: number | null
    lifetime_mid: number | null
    due: boolean
  }
}

export type BoosterKpi = {
  units: number
  total: number
  ovh: number
  midlife: number
  unit_event: number
  /** jumlah unit yang sudah punya event MIDLIFE (dipakai "sudah proker") */
  unit_midlife?: number
  due: number
  last_date: string | null
  interval: number
}

export type BoosterFilters = {
  product: string[]
  model: string[]
  type: string[]
  interval: number
  min_date: string | null
  max_date: string | null
}

export type BoosterUnitPage = {
  total: number
  page: number
  page_size: number
  /* jumlah unit status MIDLIFE & belum MIDLIFE pada filter aktif */
  executed_units?: number
  not_executed_units?: number
  data: BoosterUnit[]
}

export type BoosterImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: {
    units?: number
    events?: number
    ovh?: number
    midlife?: number
    inserted?: number
    updated?: number
    duplicates?: number
    total_rows?: number
    files?: string[]
    errors?: unknown[]
    error?: string
  } | null
}

export async function fetchBoosterStats(): Promise<BoosterKpi> {
  const r = await api.get('/v1/booster/stats')
  return r.data
}

export async function fetchBoosterFilters(): Promise<BoosterFilters> {
  const r = await api.get('/v1/booster/filters')
  return r.data
}

export async function fetchBoosterUnits(params: {
  search?: string; product?: string; model?: string; due?: boolean; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<BoosterUnitPage> {
  const r = await api.get('/v1/booster/units', { params })
  return r.data
}

export async function fetchBoosterUnit(cn: string): Promise<BoosterDetail> {
  const r = await api.get(`/v1/booster/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function createBoosterUnit(body: Partial<BoosterUnitRow>): Promise<BoosterUnitRow> {
  const r = await api.post('/v1/booster/units', body)
  return r.data
}

export async function updateBoosterUnit(cn: string, body: Partial<BoosterUnitRow>): Promise<BoosterUnitRow> {
  const r = await api.patch(`/v1/booster/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type BoosterEventInput = {
  kind?: BoosterKind
  hm?: number | null
  service_date?: string | null
  note?: string | null
}

export async function createBoosterEvent(cn: string, body: BoosterEventInput): Promise<BoosterEvent> {
  const r = await api.post(`/v1/booster/units/${encodeURIComponent(cn)}/events`, body)
  return r.data
}

export async function updateBoosterEvent(id: number, body: BoosterEventInput): Promise<BoosterEvent> {
  const r = await api.patch(`/v1/booster/events/${id}`, body)
  return r.data
}

export async function deleteBoosterEvent(id: number): Promise<void> {
  await api.delete(`/v1/booster/events/${id}`)
}

export async function importBoosterXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/booster/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchBoosterImportStatus(id: string): Promise<BoosterImportStatus> {
  const r = await api.get(`/v1/booster/import/${id}`)
  return r.data
}

// --- Proker Thermostat CAT -----------------------------------------------
export type ThermostatUnit = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
  interval_hm: number
  last_hm: number | null
  last_date: string | null
  modif_hm: number | null
  modif_date: string | null
  modif_status: string | null
  wr: string | null
  eta_parts: string | null
  eta_exec: string | null
  rad_hm: number | null
  rad_date: string | null
  rad_upper: number | null
  rad_lower: number | null
  rad_remark: string | null
  deviasi: number | null
  lifetime: number | null
  due: boolean | null
}

export type ThermostatKpi = {
  units: number
  done: number
  not_yet: number
  due: number
  interval: number
  last_date: string | null
}

export type ThermostatFilters = {
  product: string[]
  model: string[]
  type: string[]
  interval: number
}

export type ThermostatUnitPage = {
  total: number
  page: number
  page_size: number
  /* jumlah unit modif 74°C DONE & belum DONE pada filter aktif */
  executed_units?: number
  not_executed_units?: number
  data: ThermostatUnit[]
}

export type ThermostatImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: { units?: number; done?: number; not_yet?: number; due?: number; files?: string[]; errors?: unknown[]; error?: string } | null
}

export async function fetchThermostatStats(): Promise<ThermostatKpi> {
  const r = await api.get('/v1/thermostat/stats')
  return r.data
}
export async function fetchThermostatFilters(): Promise<ThermostatFilters> {
  const r = await api.get('/v1/thermostat/filters')
  return r.data
}
export async function fetchThermostatUnits(params: {
  search?: string; product?: string; model?: string; status?: string; due?: boolean
  executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<ThermostatUnitPage> {
  const r = await api.get('/v1/thermostat/units', { params })
  return r.data
}
export async function createThermostatUnit(body: Partial<ThermostatUnit>): Promise<ThermostatUnit> {
  const r = await api.post('/v1/thermostat/units', body)
  return r.data
}
export async function updateThermostatUnit(cn: string, body: Partial<ThermostatUnit>): Promise<ThermostatUnit> {
  const r = await api.patch(`/v1/thermostat/units/${encodeURIComponent(cn)}`, body)
  return r.data
}
export async function deleteThermostatUnit(cn: string): Promise<void> {
  await api.delete(`/v1/thermostat/units/${encodeURIComponent(cn)}`)
}
export async function importThermostatXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/thermostat/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}
export async function fetchThermostatImportStatus(id: string): Promise<ThermostatImportStatus> {
  const r = await api.get(`/v1/thermostat/import/${id}`)
  return r.data
}

// --- Proker Midlife Injector Primer --------------------------------------
export type InjectorStatus = 'DONE' | 'PLAN'

export type InjectorReplacement = {
  id: number
  cn: string
  seq: number
  position: number
  hm: number | null
  status: InjectorStatus
  note: string | null
}

export type InjectorUnitRow = {
  cn: string
  no: number | null
  unit_model: string | null
  product: string | null
  unit_type: string | null
  hm_now: number | null
  interval_hm: number
}

export type InjectorUnit = InjectorUnitRow & {
  repl_count: number
  done_count: number
  plan_count: number
  last_hm: number | null
  last_seq: number | null
  age_hm: number | null
  next_plan_hm: number
  hours_to_go: number | null
}

export type InjectorPosition = {
  position: number
  seq: number | null
  hm: number | null
  status: InjectorStatus | null
  age: number | null
}

export type InjectorDetail = {
  unit: InjectorUnit
  replacements: InjectorReplacement[]
  positions: InjectorPosition[]
  stats: {
    replacements: number
    done: number
    plan: number
    hm_now: number | null
    interval_hm: number
    last_hm: number | null
    last_seq: number | null
    age_hm: number | null
    next_plan_hm: number
    hours_to_go: number | null
    due: boolean
  }
}

export type InjectorKpi = {
  units: number
  total: number
  done: number
  plan: number
  unit_with_repl: number
  /** jumlah unit yang sudah punya penggantian DONE ("sudah proker") */
  unit_done?: number
  due: number
  interval: number
  positions: number
}

export type InjectorFilters = {
  product: string[]
  model: string[]
  type: string[]
  interval: number
  positions: number
}

export type InjectorUnitPage = {
  total: number
  page: number
  page_size: number
  /* jumlah unit sudah DONE & belum DONE pada filter aktif */
  executed_units?: number
  not_executed_units?: number
  data: InjectorUnit[]
}

export type InjectorImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: {
    units?: number
    replacements?: number
    done?: number
    plan?: number
    unit_with_repl?: number
    inserted?: number
    updated?: number
    duplicates?: number
    total_rows?: number
    files?: string[]
    errors?: unknown[]
    error?: string
  } | null
}

export async function fetchInjectorStats(): Promise<InjectorKpi> {
  const r = await api.get('/v1/injector/stats')
  return r.data
}

export async function fetchInjectorFilters(): Promise<InjectorFilters> {
  const r = await api.get('/v1/injector/filters')
  return r.data
}

export async function fetchInjectorUnits(params: {
  search?: string; product?: string; model?: string; due?: boolean; executed?: 'yes' | 'no'
  sort?: string; order?: 'asc' | 'desc'; page?: number; page_size?: number
}): Promise<InjectorUnitPage> {
  const r = await api.get('/v1/injector/units', { params })
  return r.data
}

export async function fetchInjectorUnit(cn: string): Promise<InjectorDetail> {
  const r = await api.get(`/v1/injector/units/${encodeURIComponent(cn)}`)
  return r.data
}

export async function createInjectorUnit(body: Partial<InjectorUnitRow>): Promise<InjectorUnitRow> {
  const r = await api.post('/v1/injector/units', body)
  return r.data
}

export async function updateInjectorUnit(cn: string, body: Partial<InjectorUnitRow>): Promise<InjectorUnitRow> {
  const r = await api.patch(`/v1/injector/units/${encodeURIComponent(cn)}`, body)
  return r.data
}

export type InjectorReplacementInput = {
  seq: number
  positions: number[]
  hm?: number | null
  status?: InjectorStatus
  note?: string | null
}

export async function createInjectorReplacements(
  cn: string,
  body: InjectorReplacementInput,
): Promise<{ cn: string; seq: number; created: number; data: InjectorReplacement[] }> {
  const r = await api.post(`/v1/injector/units/${encodeURIComponent(cn)}/replacements`, body)
  return r.data
}

export async function updateInjectorReplacement(
  id: number,
  body: { seq?: number; position?: number; hm?: number | null; status?: InjectorStatus; note?: string | null },
): Promise<InjectorReplacement> {
  const r = await api.patch(`/v1/injector/replacements/${id}`, body)
  return r.data
}

export async function deleteInjectorReplacement(id: number): Promise<void> {
  await api.delete(`/v1/injector/replacements/${id}`)
}

export async function deleteInjectorGroup(cn: string, seq: number): Promise<void> {
  await api.delete(`/v1/injector/units/${encodeURIComponent(cn)}/replacements/${seq}`)
}

export async function importInjectorXlsx(files: File[]): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  const r = await api.post('/v1/injector/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchInjectorImportStatus(id: string): Promise<InjectorImportStatus> {
  const r = await api.get(`/v1/injector/import/${id}`)
  return r.data
}

// --- Manpower Inovasi (snapshot bulanan RptInnovatorMonthly) ---------------
export type ManpowerPeriod = {
  periode: string
  manpower: number
  /** Status "General Crew": dikecualikan dari perhitungan performa. */
  general_crew: number
  /** manpower - general_crew; dipakai sebagai pembagi persentase. */
  assessed: number
  innovator_ss: number
  ss_closed: number
  coverage_pct: number
  updated_at?: string | null
}

export type ManpowerDept = {
  dept: string
  manpower: number
  general_crew: number
  assessed: number
  innovator_ss: number
  coverage_pct: number
  ss_closed: number
  ss_per_manpower: number
}

export type ManpowerSummary = {
  periode: string
  manpower: number
  general_crew: number
  assessed: number
  innovator_ss: number
  innovator_qcc: number
  innovator_all: number
  coverage_pct: number
  ss_closed: number
  ss_per_manpower: number
  dt_closed: number
  qcp_closed: number
  qcc_closed: number
  updated_at?: string | null
  dept: ManpowerDept[]
}

export type ManpowerRecord = {
  nrp: string
  nama: string | null
  jabatan: string | null
  dept: string | null
  divisi: string | null
  distrik: string | null
  dt_closed: number
  qcp_closed: number
  qcc_closed: number
  ss_a: number
  ss_b: number
  ss_c: number
  ss_d: number
  ss_e: number
  ss_f: number
  ss_closed: number
  innovator_ss: number
  innovator_qcc: number
  innovator_all: number
}

export type ManpowerRecordPage = {
  total: number
  page: number
  page_size: number
  data: ManpowerRecord[]
}

export type ManpowerImportStatus = {
  id: string
  filename: string
  status: string
  total_rows: number
  ok_rows: number
  fail_rows: number
  processed_rows: number
  uploaded_by?: string | null
  created_at?: string
  errors?: {
    inserted?: number
    updated?: number
    deleted?: number
    duplicates?: number
    skipped_dept?: number
    profiles_created?: number
    dept_filter?: string[]
    periods?: string[]
    files?: string[]
    total_rows?: number
    errors?: unknown[]
    error?: string
  } | null
}

export async function importManpowerXlsx(
  files: File[], periode?: string,
): Promise<{ import_id: string; status: string; files: number }> {
  const form = new FormData()
  files.forEach((f) => form.append('files', f))
  if (periode) form.append('periode', periode)
  const r = await api.post('/v1/manpower/import', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  return r.data
}

export async function fetchManpowerImportStatus(id: string): Promise<ManpowerImportStatus> {
  const r = await api.get(`/v1/manpower/import/${id}`)
  return r.data
}

export async function fetchManpowerPeriods(): Promise<ManpowerPeriod[]> {
  const r = await api.get('/v1/manpower/periods')
  return r.data
}

export async function fetchManpowerSummary(params: { periode: string; dept?: string; divisi?: string }): Promise<ManpowerSummary> {
  const r = await api.get('/v1/manpower/summary', { params })
  return r.data
}

export async function fetchManpowerTrend(params: { dept?: string; divisi?: string }): Promise<ManpowerPeriod[]> {
  const r = await api.get('/v1/manpower/trend', { params })
  return r.data
}

export async function fetchManpowerRecords(params: {
  periode: string; dept?: string; divisi?: string; search?: string
  innovator?: boolean; page?: number; page_size?: number; sort?: string; dir?: 'asc' | 'desc'
}): Promise<ManpowerRecordPage> {
  const r = await api.get('/v1/manpower/records', { params })
  return r.data
}


// --- Manpower (pengelompokan Section/Crew/Status) -------------------------
export type ManpowerBreakdown = {
  label: string
  total: number
  staff: number
  mekanik: number
  repairman: number
  general_crew: number
}

export type ManpowerProfileRow = {
  nrp: string
  nama: string | null
  jabatan: string | null
  dept: string | null
  divisi: string | null
  distrik: string | null
  section: string | null
  crew: string | null
  status: string | null
  auto_filled: boolean
  ss_closed: number
  innovator_ss: number
  innovator_all: number
}

export type ManpowerManage = {
  periode: string | null
  manpower: number
  profiled: number
  classified: number
  unclassified: number
  staff: number
  mekanik: number
  repairman: number
  general_crew: number
  /** manpower - general_crew; dasar persentase Staff/Mekanik di dashboard. */
  assessed: number
  by_section: ManpowerBreakdown[]
  by_crew: ManpowerBreakdown[]
  by_status: ManpowerBreakdown[]
  sections: string[]
  crews: string[]
  statuses: string[]
  depts: string[]
  total: number
  page: number
  page_size: number
  data: ManpowerProfileRow[]
}

export async function fetchManpowerManage(params: {
  periode?: string; dept?: string; section?: string; crew?: string; status?: string
  /** Drill-down label kartu "Rincian per Section/Crew" (label mentah kartu). */
  section_label?: string; crew_label?: string
  search?: string; page?: number; page_size?: number; sort?: string; dir?: 'asc' | 'desc'
}): Promise<ManpowerManage> {
  const r = await api.get('/v1/manpower/manage', { params })
  return r.data
}

export async function fetchManpowerProfilePeriods(): Promise<ManpowerPeriod[]> {
  const r = await api.get('/v1/manpower/periods')
  return r.data
}

export async function updateManpowerProfile(
  nrp: string,
  body: { section?: string | null; crew?: string | null; status?: string | null },
): Promise<ManpowerProfileRow> {
  const r = await api.patch(`/v1/manpower/manage/${encodeURIComponent(nrp)}`, body)
  return r.data
}

export async function bulkManpowerProfile(body: {
  nrps: string[]
  section?: string | null
  crew?: string | null
  status?: string | null
}): Promise<{ updated: number; nrps: number }> {
  const r = await api.post('/v1/manpower/manage/bulk', body)
  return r.data
}

export async function autofillManpowerProfile(): Promise<{
  checked: number; created: number; filled: number; updated: number; skipped: number
}> {
  const r = await api.post('/v1/manpower/manage/autofill', {})
  return r.data
}

// Summary Program Kerja (matriks CN x modul proker, grup Technical Expert)

export type ProkerSummaryCell = { hm: number | null; date: string | null }

export type ProkerSummaryUnit = {
  cn: string
  model: string | null
  product: string | null
  cells: Record<string, ProkerSummaryCell>
}

export type ProkerSummaryResp = {
  modules: { key: string; label: string }[]
  units: ProkerSummaryUnit[]
  total: number
}

export async function fetchProkerSummary(search?: string): Promise<ProkerSummaryResp> {
  const r = await api.get('/v1/proker-summary', {
    params: search ? { search } : undefined,
  })
  return r.data
}

export async function exportProkerSummaryXlsx(search?: string) {
  const r = await api.get('/v1/proker-summary/export', {
    params: search ? { search } : undefined,
    responseType: 'blob',
  })
  const url = URL.createObjectURL(r.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'Summary Program Kerja.xlsx'
  a.click()
  URL.revokeObjectURL(url)
}

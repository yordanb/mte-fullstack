import { useEffect, useState } from 'react'
import { can, errMsg, fetchDriveFiles, fetchDriveSyncStatus, syncDriveFile, type DriveFile, type DriveFilesResp } from '../api/client'

type Job = {
  import_id: string
  filename: string
  module: string
  module_label: string
  status: string
  total_rows: number
  processed_rows: number
  ok_rows: number
  fail_rows: number
  errors?: unknown
}

function fmtDT(v?: string | null) {
  if (!v) return '-'
  const d = new Date(v)
  if (isNaN(d.getTime())) return String(v)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function errText(e: unknown): string {
  if (!e) return ''
  if (typeof e === 'string') return e
  if (typeof e === 'object') {
    const o = e as Record<string, unknown>
    if (typeof o.error === 'string') return o.error
    return JSON.stringify(e)
  }
  return String(e)
}

export default function DriveSync({ onBack }: { onBack: () => void }) {
  const [resp, setResp] = useState<DriveFilesResp | null>(null)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const [job, setJob] = useState<Job | null>(null)
  const [busyId, setBusyId] = useState('')
  const [notice, setNotice] = useState<{ file: DriveFile; message: string; synced_at?: string | null } | null>(null)
  const canUpload = can('import', 'add')

  const load = async () => {
    setLoading(true)
    setMsg('')
    try {
      setResp(await fetchDriveFiles())
    } catch (e) {
      setMsg(`Gagal memuat file Google Drive: ${errMsg(e)}`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const poll = async (id: string) => {
    for (;;) {
      await new Promise((r) => setTimeout(r, 2000))
      try {
        const s = await fetchDriveSyncStatus(id)
        setJob({
          import_id: s.id,
          filename: s.filename,
          module: s.module ?? '',
          module_label: s.module_label ?? s.module ?? '',
          status: s.status,
          total_rows: s.total_rows,
          processed_rows: s.processed_rows,
          ok_rows: s.ok_rows,
          fail_rows: s.fail_rows,
          errors: s.errors,
        })
        if (s.status === 'COMMITTED' || s.status === 'FAILED') break
      } catch (e) {
        setMsg(`Gagal memantau progres: ${errMsg(e)}`)
        break
      }
    }
  }

  const sync = async (f: DriveFile, force = false) => {
    if (!f.supported) return
    setBusyId(f.id)
    setMsg('')
    setNotice(null)
    setJob({
      import_id: '', filename: f.name, module: f.module ?? '',
      module_label: f.module_label ?? '', status: 'PROCESSING',
      total_rows: 0, processed_rows: 0, ok_rows: 0, fail_rows: 0,
    })
    try {
      const r = await syncDriveFile(f.id, f.name, { modified_time: f.modified_time, force })
      if (r.status === 'SKIPPED') {
        setJob(null)
        setNotice({ file: f, message: r.message ?? 'File sudah disync.', synced_at: r.synced_at })
        return
      }
      setJob({
        import_id: r.import_id, filename: r.filename ?? f.name, module: r.module ?? '',
        module_label: r.module_label ?? '', status: r.status,
        total_rows: 0, processed_rows: 0, ok_rows: 0, fail_rows: 0,
      })
      poll(r.import_id).then(() => load())
    } catch (e) {
      setMsg(`Sync gagal: ${errMsg(e)}`)
      setJob(null)
    } finally {
      setBusyId('')
    }
  }

  const pct = job && job.total_rows > 0
    ? Math.min(100, Math.round((job.processed_rows / job.total_rows) * 100))
    : 0

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-theme-lg font-semibold">Sync Google Drive</h2>
          <p className="text-theme-sm text-gray-500">
            Ambil file Excel dari folder Google Drive lalu perbarui database
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button className="rounded-lg border px-4 py-2 text-theme-sm" onClick={load} disabled={loading}>
            {loading ? 'Memuat...' : 'Refresh daftar file'}
          </button>
          <button className="rounded-lg bg-brand-500 px-4 py-2 text-theme-sm text-white" onClick={onBack}>
            Kembali ke Update Data
          </button>
        </div>
      </div>

      {msg && <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-theme-sm text-red-700">{msg}</p>}

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-theme-sm text-amber-800">
          <span>
            <b>{notice.file.name}</b>: {notice.message}
            {notice.synced_at ? ` (sync terakhir: ${fmtDT(notice.synced_at)})` : ''}
          </span>
          {canUpload && (
            <button
              className="rounded-lg border border-amber-400 px-3 py-1.5 text-theme-sm font-medium hover:bg-amber-100"
              onClick={() => sync(notice.file, true)}
              disabled={busyId === notice.file.id || job?.status === 'PROCESSING'}
            >
              Tetap sync ulang
            </button>
          )}
        </div>
      )}

      {resp && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 text-theme-sm dark:border-gray-700 dark:bg-gray-900">
          <p className="text-gray-500">
            Folder:{' '}
            <a className="text-brand-600 underline" href={resp.folder_url} target="_blank" rel="noreferrer">
              {resp.folder_id}
            </a>
            {' '}· sumber daftar: <b>{resp.mode === 'api' ? 'Google Drive API' : 'halaman publik'}</b>
          </p>
          {resp.hint && <p className="mt-1 text-amber-700">{resp.hint}</p>}
        </div>
      )}

      {resp && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <h3 className="mb-2 font-semibold">Data yang bisa diupdate</h3>
          <ul className="grid grid-cols-1 gap-2 text-theme-sm sm:grid-cols-2">
            {resp.modules.map((m) => (
              <li key={m.key} className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-gray-800">
                <b>{m.label}</b>
                <span className="block text-theme-xs text-gray-500">{m.description}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {job && (
        <div className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold">{job.filename}</p>
              <p className="text-theme-xs text-gray-500">{job.module_label || job.module || 'Mendeteksi modul...'}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-theme-xs font-semibold ${
              job.status === 'COMMITTED' ? 'bg-green-100 text-green-700'
                : job.status === 'FAILED' ? 'bg-red-100 text-red-700'
                  : 'bg-amber-100 text-amber-700'}`}>
              {job.status === 'COMMITTED' ? 'SUKSES' : job.status === 'FAILED' ? 'GAGAL' : 'PROSES'}
            </span>
          </div>
          <div className="mt-3">
            {job.total_rows === 0 && job.status === 'PROCESSING' ? (
              <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                <div className="h-2 w-1/3 animate-pulse rounded-full bg-brand-500" />
              </div>
            ) : (
              <div className="h-2 w-full rounded-full bg-gray-200">
                <div className={`h-2 rounded-full ${job.status === 'FAILED' ? 'bg-red-500' : 'bg-brand-500'}`}
                  style={{ width: `${job.status === 'COMMITTED' || job.status === 'FAILED' ? 100 : pct}%` }} />
              </div>
            )}
            <p className="mt-1 text-theme-sm text-gray-600">
              {job.status === 'COMMITTED'
                ? `Selesai: ok=${job.ok_rows.toLocaleString('id-ID')} gagal=${job.fail_rows.toLocaleString('id-ID')}`
                : job.status === 'FAILED'
                  ? `Gagal: ${errText(job.errors) || 'cek log api'}`
                  : job.total_rows > 0
                    ? `Menyimpan ${job.processed_rows.toLocaleString('id-ID')}/${job.total_rows.toLocaleString('id-ID')} (${pct}%)`
                    : 'Membaca & validasi file...'}
            </p>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900">
        <table className="w-full text-left text-theme-sm">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="p-3">No</th>
              <th className="p-3">Nama File</th>
              <th className="p-3">Modified</th>
              <th className="p-3">Sync Terakhir</th>
              <th className="p-3">Data yang diupdate</th>
              <th className="p-3">Status</th>
              <th className="p-3">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {(resp?.files ?? []).map((f, i) => (
              <tr key={f.id}>
                <td className="p-3">{i + 1}</td>
                <td className="p-3 font-medium">{f.name}</td>
                <td className="p-3 whitespace-nowrap text-gray-500">{fmtDT(f.modified_time)}</td>
                <td className="p-3 whitespace-nowrap">
                  {f.in_progress ? (
                    <span className="text-amber-700">Sedang diproses...</span>
                  ) : f.last_sync_at ? (
                    <div className="flex flex-col">
                      <span>{fmtDT(f.last_sync_at)}</span>
                      {f.changed_since_sync ? (
                        <span className="text-theme-xs text-amber-700">File berubah sejak sync terakhir</span>
                      ) : (
                        <span className="text-theme-xs text-green-700">Sudah disync</span>
                      )}
                    </div>
                  ) : (
                    <span className="text-gray-400">Belum pernah</span>
                  )}
                </td>
                <td className="p-3">{f.module_label ?? <span className="text-gray-400">tidak dikenali</span>}</td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-0.5 text-theme-xs font-semibold ${
                    f.supported ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                    {f.supported ? 'Didukung' : 'Tidak didukung'}
                  </span>
                </td>
                <td className="p-3">
                  <button
                    className="rounded-lg bg-brand-500 px-3 py-1.5 text-theme-sm text-white disabled:opacity-40"
                    disabled={!f.supported || !canUpload || f.in_progress || busyId === f.id || job?.status === 'PROCESSING'}
                    onClick={() => sync(f)}
                  >
                    {busyId === f.id ? 'Mengunduh...' : 'Sync'}
                  </button>
                </td>
              </tr>
            ))}
            {resp && resp.files.length === 0 && (
              <tr>
                <td className="p-4 text-center text-gray-500" colSpan={7}>Belum ada file di folder Google Drive.</td>
              </tr>
            )}
            {!resp && loading && (
              <tr>
                <td className="p-4 text-center text-gray-500" colSpan={7}>Memuat daftar file...</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!canUpload && (
        <p className="text-theme-sm text-amber-700">
          Role Anda tidak memiliki izin tambah data di menu Update Data, tombol Sync dinonaktifkan.
        </p>
      )}
    </div>
  )
}

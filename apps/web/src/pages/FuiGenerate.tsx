import { useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchEquipment, fetchFuiGenerate, fetchFuiOilTables, errMsg,
  type FuiDailyRow, type FuiFollowupRow, type FuiPayload,
} from '../api/client'

/** Jembatan ke template FUI (apps/web/public/fui) yang dirender di iframe. */
type FuiWin = Window & { fui?: { render: (p: unknown) => void; print: () => void } }

const BLANK_DAILY: FuiDailyRow = {
  date: '', cn: '', section: '', trouble: '', hmStart: '', loc: '',
  startTime: '', finishTime: '', total: '', action: '', mechanic: '', mechanic2: '',
}

const DAILY_COLS: { key: keyof FuiDailyRow; label: string; w: string }[] = [
  { key: 'date', label: 'DATE', w: 'w-20' },
  { key: 'cn', label: 'C/N', w: 'w-16' },
  { key: 'section', label: 'SECTION', w: 'w-16' },
  { key: 'trouble', label: 'Trouble', w: 'w-48' },
  { key: 'hmStart', label: 'HM Start', w: 'w-20' },
  { key: 'loc', label: 'LOC', w: 'w-24' },
  { key: 'startTime', label: 'Start', w: 'w-16' },
  { key: 'finishTime', label: 'Finish', w: 'w-16' },
  { key: 'total', label: 'Total', w: 'w-14' },
  { key: 'action', label: 'Action', w: 'w-44' },
  { key: 'mechanic', label: 'Mechanic', w: 'w-20' },
  { key: 'mechanic2', label: 'Mechanic 2', w: 'w-20' },
]

const BLANK: FuiPayload = {
  company: {
    name: 'PT PAMAPERSADA NUSANTARA',
    tagline: 'MINING AND EARTHMOVING CONTRACTOR',
    logo: '/fui/logo-pap.png',
  },
  document: { title: 'Follow-Up Instruction', unitCode: 'PAP' },
  report: { no: '', date: '', site: '', page: '1 OF 1' },
  machine: { code: '', codeDup: '', model: '', serialNo: '', lifetimeOfEngine: '', smr: '' },
  sections: {
    technicalDataAnalyst: 'Technical Data Analyst',
    dailyBreakdown: 'DAILY BREAKDOWN',
    alternativeActionFromCause: 'Alternative Action from Cause',
    actionTakenByMechanics: 'Action Taken by Mechanics',
  },
  labels: { unitCode: 'PAP' },
  technicalDataAnalyst: { image: '', text: '' },
  dailyBreakdown: [],
  followUpRows: [
    { cause: '', alternativeAction: '', actionTaken: '' },
  ],
  signOff: { actionDate: '', hmUnit: '', mechanic: '', signatureUrl: '' },
}

const PAD_FOLLOWUP = 4
const SHEET_W = 794 // 595.28pt @96dpi
const SHEET_H = 1123 // 841.89pt @96dpi

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

const emptyFollowups = (rows: FuiFollowupRow[]): FuiFollowupRow[] => {
  const out = rows.slice(0, PAD_FOLLOWUP).map((r) => ({ ...r }))
  while (out.length < PAD_FOLLOWUP) {
    out.push({ cause: '', alternativeAction: '', actionTaken: '' })
  }
  return out
}

const inp = 'w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-theme-sm ' +
  'dark:border-gray-700 dark:bg-gray-900'

export default function FuiGeneratePage() {
  const [cn, setCn] = useState('')
  const [data, setData] = useState<FuiPayload>(() => ({
    ...clone(BLANK), followUpRows: emptyFollowups([]),
  }))
  const [options, setOptions] = useState<{ cn: string; unit_type?: string | null; unit_model?: string | null }[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const [showOil, setShowOil] = useState(true)
  const [scale, setScale] = useState(1)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Saran code number (datalist) dari master equipment.
  useEffect(() => {
    const q = cn.trim()
    if (q.length < 2) { setOptions([]); return }
    const t = window.setTimeout(() => {
      fetchEquipment({ search: q, page_size: 8 })
        .then((r) => setOptions(r.data))
        .catch(() => setOptions([]))
    }, 300)
    return () => window.clearTimeout(t)
  }, [cn])

  // Skala preview supaya A4 muat lebar kontainer.
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const fit = () => setScale(Math.min(1, (el.clientWidth - 2) / SHEET_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Kirim payload ke template setiap kali form berubah.
  const templateData = useMemo<FuiPayload>(() => ({
    ...data, oilTables: showOil ? (data.oilTables ?? []) : [],
  }), [data, showOil])

  useEffect(() => {
    const w = frameRef.current?.contentWindow as FuiWin | null
    if (!ready || !w?.fui) return
    try { w.fui.render(templateData) } catch { /* template belum siap */ }
  }, [templateData, ready])

  const patch = (fn: (d: FuiPayload) => void) => {
    setData((prev) => { const next = clone(prev); fn(next); return next })
  }

  const setField = (path: string, value: string) => patch((d) => {
    const parts = path.split('.')
    let cur: Record<string, unknown> = d as unknown as Record<string, unknown>
    for (let i = 0; i < parts.length - 1; i++) {
      cur = cur[parts[i]] as Record<string, unknown>
    }
    cur[parts[parts.length - 1]] = value
    if (path === 'machine.code') d.machine.codeDup = value
  })

  const load = async () => {
    const unit = cn.trim().toUpperCase()
    if (!unit) { setMsg('Isi code number dulu.'); return }
    try {
      setBusy(true); setMsg('')
      const payload = await fetchFuiGenerate(unit)
      // Tabel "10 oil terakhir per component": cara sama seperti submenu FUI
      // (daftar component + fetchResults per component).
      let comps = payload.oilTables?.length ?? 0
      try {
        const tables = await fetchFuiOilTables(unit)
        if (tables.length) { payload.oilTables = tables; comps = tables.length }
      } catch { /* biarkan pakai oilTables dari payload / narasi analyst */ }
      payload.followUpRows = emptyFollowups(payload.followUpRows)
      setData(payload)
      setCn(unit)
      const src = payload.source
      setMsg(payload.found === false
        ? `${unit} tidak ada di master Equipment — data DBR/oil tetap dimuat bila ada.`
        : `Dimuat: ${src?.dbr_rows ?? 0} baris DBR, ${comps} component oil, ` +
          `${src?.suggest_rows ?? 0} saran.`)
    } catch (e) { setMsg(`gagal: ${errMsg(e)}`) }
    finally { setBusy(false) }
  }

  const reset = () => {
    setData({ ...clone(BLANK), followUpRows: emptyFollowups([]) })
    setMsg('')
  }

  const print = () => {
    const w = frameRef.current?.contentWindow as FuiWin | null
    if (!w) return
    try { w.focus(); w.fui?.print() } catch { window.print() }
  }

  const setDaily = (i: number, key: keyof FuiDailyRow, value: string) => patch((d) => {
    d.dailyBreakdown[i] = { ...d.dailyBreakdown[i], [key]: value }
  })

  const addDaily = () => patch((d) => {
    d.dailyBreakdown.push({ ...BLANK_DAILY, cn: d.machine.code })
  })

  const delDaily = (i: number) => patch((d) => { d.dailyBreakdown.splice(i, 1) })

  const setFollow = (i: number, key: keyof FuiFollowupRow, value: string) => patch((d) => {
    const rows = emptyFollowups(d.followUpRows)
    rows[i] = { ...rows[i], [key]: value }
    d.followUpRows = rows
  })

  const summary = useMemo(() => {
    const d = data.dailyBreakdown
    return `${d.length} baris daily breakdown · ${data.followUpRows.filter((r) =>
      r.cause.trim() || r.alternativeAction.trim()).length} baris follow-up`
  }, [data])

  const oilStats = useMemo(() => {
    const tables = data.oilTables ?? []
    return {
      comps: tables.length,
      rows: tables.reduce((n, t) => n + t.rows.length, 0),
    }
  }, [data.oilTables])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-theme-xl font-semibold">FUI Generate</h2>
          <p className="text-theme-sm text-gray-500">
            Susun Follow-Up Instruction A4 lalu cetak / simpan PDF. Data awal diambil dari
            master equipment, DBR, oil analysis, dan saran follow-up.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a className="rounded-lg border px-3 py-2 text-theme-sm hover:bg-gray-50 dark:hover:bg-white/5"
            href="/fui/index.html" target="_blank" rel="noreferrer">Template</a>
          <button className="rounded-lg border px-3 py-2 text-theme-sm hover:bg-gray-50 disabled:opacity-40 dark:hover:bg-white/5"
            onClick={reset} disabled={busy}>Kosongkan</button>
          <button className="rounded-lg bg-brand-500 px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={print} disabled={!ready}>Cetak / Export PDF</button>
        </div>
      </div>

      {msg && <p className="text-theme-sm text-gray-600 dark:text-gray-300">{msg}</p>}

      <div className="grid gap-4 xl:grid-cols-[440px_minmax(0,1fr)]">
        {/* --------------------------------- form --------------------------------- */}
        <div className="flex flex-col gap-3">
          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="mb-2 font-semibold">Unit</p>
            <div className="flex gap-2">
              <input className={inp} list="fui-cn-options" placeholder="Code number cth WP943"
                value={cn} onChange={(e) => setCn(e.target.value.toUpperCase())}
                onKeyDown={(e) => { if (e.key === 'Enter') load() }} />
              <datalist id="fui-cn-options">
                {options.map((o) => (
                  <option key={o.cn} value={o.cn}>
                    {[o.unit_type, o.unit_model].filter(Boolean).join(' / ')}
                  </option>
                ))}
              </datalist>
              <button className="shrink-0 rounded-lg bg-brand-500 px-3 py-1.5 text-sm text-white disabled:opacity-40"
                onClick={load} disabled={busy}>{busy ? 'Memuat...' : 'Muat'}</button>
            </div>
            <p className="mt-2 text-theme-xs text-gray-400">{summary}</p>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="mb-2 font-semibold">Report &amp; Machine</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="col-span-2 text-theme-xs text-gray-500">Report No
                <input className={inp} value={data.report.no}
                  onChange={(e) => setField('report.no', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Report Date
                <input className={inp} value={data.report.date}
                  onChange={(e) => setField('report.date', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Site
                <input className={inp} value={data.report.site}
                  onChange={(e) => setField('report.site', e.target.value.toUpperCase())} />
              </label>
              <label className="text-theme-xs text-gray-500">Page
                <input className={inp} value={data.report.page}
                  onChange={(e) => setField('report.page', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Label bar kuning
                <input className={inp} value={data.labels.unitCode}
                  onChange={(e) => setField('labels.unitCode', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Machine Code
                <input className={inp} value={data.machine.code}
                  onChange={(e) => setField('machine.code', e.target.value.toUpperCase())} />
              </label>
              <label className="text-theme-xs text-gray-500">Machine Model
                <input className={inp} value={data.machine.model}
                  onChange={(e) => setField('machine.model', e.target.value)} />
              </label>
              <label className="col-span-2 text-theme-xs text-gray-500">Serial No
                <input className={inp} value={data.machine.serialNo}
                  onChange={(e) => setField('machine.serialNo', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Lifetime of Engine
                <input className={inp} value={data.machine.lifetimeOfEngine}
                  onChange={(e) => setField('machine.lifetimeOfEngine', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">Machine SMR
                <input className={inp} value={data.machine.smr}
                  onChange={(e) => setField('machine.smr', e.target.value)} />
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold">Technical Data Analyst</p>
              <span className="text-theme-xs text-gray-400">
                {oilStats.comps} component · {oilStats.rows} sample
              </span>
            </div>
            <label className="flex items-start gap-2 text-theme-sm">
              <input type="checkbox" className="mt-0.5" checked={showOil}
                onChange={(e) => setShowOil(e.target.checked)} />
              <span>
                Tampilkan <b>10 oil terakhir per component</b> (tabel seperti submenu FUI)
                <span className="mt-0.5 block text-theme-xs text-gray-400">
                  Diambil dari data oil lab unit ini; font mengecil otomatis bila component banyak.
                </span>
              </span>
            </label>
            <label className="mt-3 block text-theme-xs text-gray-500">
              Catatan analyst (dipakai bila tabel oil dimatikan)
              <textarea className={`${inp} mt-1 min-h-24 font-mono`} value={data.technicalDataAnalyst.text}
                onChange={(e) => setField('technicalDataAnalyst.text', e.target.value)}
                placeholder="Narasi analisis / rekomendasi." />
            </label>
            <label className="mt-2 block text-theme-xs text-gray-500">Gambar (URL, opsional)
              <input className={inp} value={data.technicalDataAnalyst.image}
                onChange={(e) => setField('technicalDataAnalyst.image', e.target.value)}
                placeholder="/fui/technical-data-analyst.png" />
            </label>
            {showOil && oilStats.comps === 0 && (
              <p className="mt-2 text-theme-xs text-yellow-700">
                Belum ada data oil — muat code number dulu agar tabel terisi.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold">Follow-Up (maks 4 baris)</p>
            </div>
            <div className="flex flex-col gap-2">
              {emptyFollowups(data.followUpRows).map((r, i) => (
                <div key={i} className="grid gap-1 rounded-lg border border-gray-100 p-2 dark:border-gray-800">
                  <input className={inp} placeholder={`Cause ${i + 1}`} value={r.cause}
                    onChange={(e) => setFollow(i, 'cause', e.target.value)} />
                  <input className={inp} placeholder="Alternative action" value={r.alternativeAction}
                    onChange={(e) => setFollow(i, 'alternativeAction', e.target.value)} />
                  <input className={inp} placeholder="Action taken by mechanics" value={r.actionTaken}
                    onChange={(e) => setFollow(i, 'actionTaken', e.target.value)} />
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="mb-2 font-semibold">Sign off</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-theme-xs text-gray-500">Action Date
                <input className={inp} value={data.signOff.actionDate}
                  onChange={(e) => setField('signOff.actionDate', e.target.value)} />
              </label>
              <label className="text-theme-xs text-gray-500">HM Unit
                <input className={inp} value={data.signOff.hmUnit}
                  onChange={(e) => setField('signOff.hmUnit', e.target.value)} />
              </label>
              <label className="col-span-2 text-theme-xs text-gray-500">Mechanic
                <input className={inp} value={data.signOff.mechanic}
                  onChange={(e) => setField('signOff.mechanic', e.target.value)} />
              </label>
              <label className="col-span-2 text-theme-xs text-gray-500">Signature URL (opsional)
                <input className={inp} value={data.signOff.signatureUrl}
                  onChange={(e) => setField('signOff.signatureUrl', e.target.value)} />
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="font-semibold">Daily Breakdown</p>
              <button className="rounded-lg border px-2 py-1 text-theme-xs hover:bg-gray-50 dark:hover:bg-white/5"
                onClick={addDaily}>+ Baris</button>
            </div>
            <div className="overflow-x-auto">
              <table className="text-theme-xs">
                <thead>
                  <tr className="text-left text-gray-500">
                    {DAILY_COLS.map((c) => <th key={c.key} className="px-1 pb-1 font-medium">{c.label}</th>)}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.dailyBreakdown.map((row, i) => (
                    <tr key={i}>
                      {DAILY_COLS.map((c) => (
                        <td key={c.key} className="px-0.5 py-0.5">
                          <input className={`${inp} ${c.w} px-1 py-1`} value={row[c.key] ?? ''}
                            onChange={(e) => setDaily(i, c.key, e.target.value)} />
                        </td>
                      ))}
                      <td className="px-0.5">
                        <button title="Hapus baris" onClick={() => delDaily(i)}
                          className="rounded border px-1.5 py-1 text-red-600">×</button>
                      </td>
                    </tr>
                  ))}
                  {data.dailyBreakdown.length === 0 && (
                    <tr><td colSpan={DAILY_COLS.length + 1} className="py-2 text-gray-400">
                      Belum ada baris — muat dari DB atau tambah manual.
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* -------------------------------- preview ------------------------------- */}
        <div className="min-w-0">
          <div className="sticky top-0 flex flex-col gap-2">
            <p className="text-theme-xs text-gray-500">
              Preview A4 · {Math.round(scale * 100)}%
            </p>
            <div ref={boxRef} className="relative w-full overflow-hidden rounded-xl border border-gray-200 bg-[#565656] dark:border-gray-800"
              style={{ height: SHEET_H * scale }}>
              <iframe
                ref={frameRef}
                src="/fui/index.html?embed=1&v=4"
                title="FUI A4"
                onLoad={() => setReady(true)}
                className="absolute top-0 left-0 border-0 bg-white"
                style={{ width: SHEET_W, height: SHEET_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

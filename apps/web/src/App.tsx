import { Suspense, lazy, useEffect, useState } from 'react'
import Layout from './components/Layout'
import LoginPage from './pages/Login'
import { Dashboard, ImportPage, DbrPage, EquipmentPage, ActivityPage, FuiPage, SugFuiPage, SugReportPage } from './pages/Pages'
import UsersPage from './pages/Users'
import AuditPage from './pages/Audit'
import ProjectPage from './pages/Project'
import SafetyPage from './pages/Safety'
import TimelinePage from './pages/Timeline'
import StagingPage from './pages/Staging'
import MomPage from './pages/Mom'
import Mom2Page from './pages/Mom2'
import RiwayatPage from './pages/Riwayat'
import PpmPage from './pages/Ppm'
import MeasurementPage from './pages/Measurement'
import YazuPage from './pages/Yazu'
import YazuDailyCheckPage from './pages/YazuDailyCheck'
import YazuPumpingPage from './pages/YazuPumping'
import YazuPumpingDcPage from './pages/YazuPumpingDc'
import HourmeterPage from './pages/Hourmeter'
import EwacsPage from './pages/Ewacs'
import TarSupportPage from './pages/TarSupport'
import SsPage from './pages/Ss'
import SsAbPage from './pages/SsAb'
import ProkerPage from './pages/Proker'
import ProkerBoosterPage from './pages/ProkerBooster'
import ProkerInjectorPage from './pages/ProkerInjector'
import ProkerThermostatPage from './pages/Thermostat'
import ProkerPanelPage from './pages/ProkerPanel'
import ProkerExhaustPage from './pages/ProkerExhaust'
import ProkerExhaustMitsuraPage from './pages/ProkerExhaustMitsura'
import ProkerFanDriveRebbPage from './pages/ProkerFanDriveRebb'
import ProkerFanPompaPage from './pages/ProkerFanPompa'
import ProkerGmcPage from './pages/ProkerGmc'
import ProkerFireSupBoosterPage from './pages/ProkerFireSupBooster'
import ProkerFireSupPrimerPage from './pages/ProkerFireSupPrimer'
import ProkerPontonPage from './pages/ProkerPonton'
import GlandPackingPage from './pages/GlandPacking'
import FuiGeneratePage from './pages/FuiGenerate'
import ProkerSummaryPage from './pages/ProkerSummary'
import ManpowerPage from './pages/Manpower'
import ManpowerGroupPage from './pages/ManpowerGroup'
import { fetchMe, can } from './api/client'

// ApexCharts berat (~700KB): muat hanya saat menu Performance dibuka.
const PerformancePage = lazy(() => import('./pages/Performance'))

// Batas diam -> auto logout: admin 60 mnt, lainnya 45 mnt.
const idleMs = (role?: string) => (role === 'admin' ? 60 : 45) * 60 * 1000

export default function App() {
  const [authed, setAuthed] = useState(!!localStorage.getItem('mte_token'))
  const [me, setMe] = useState<{ username: string; role: string; avatar_url?: string | null } | null>(null)
  const [page, setPage] = useState('dashboard')
  const logout = () => { localStorage.clear(); setAuthed(false); setMe(null) }
  const reloadMe = () => { fetchMe().then((m) => setMe(m)).catch(() => logout()) }
  useEffect(() => {
    if (!authed) { setMe(null); return }
    // Muat profil + matriks izin dulu agar menu/tombol langsung benar.
    fetchMe().then((m) => setMe(m)).catch(() => logout())
  }, [authed])
  useEffect(() => {
    if (!authed) return
    const onUnauth = () => logout()
    window.addEventListener('mte:unauthorized', onUnauth)
    let t = window.setTimeout(logout, idleMs(me?.role))
    const reset = () => { window.clearTimeout(t); t = window.setTimeout(logout, idleMs(me?.role)) }
    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'] as const
    events.forEach((ev) => window.addEventListener(ev, reset, { passive: true }))
    return () => {
      window.removeEventListener('mte:unauthorized', onUnauth)
      window.clearTimeout(t)
      events.forEach((ev) => window.removeEventListener(ev, reset))
    }
  }, [authed, me?.role])
  if (!authed) return <LoginPage onOk={() => setAuthed(true)} />
  if (!me) return <p className="p-6 text-theme-sm text-gray-500">Memuat hak akses...</p>
  return (
    <Layout page={page} setPage={setPage} onLogout={logout} user={me} refreshUser={reloadMe}>
      {page === 'dashboard' && <Dashboard />}
      {page === 'dbr' && <DbrPage />}
      {page === 'performance' && (
        <Suspense fallback={<p className="text-theme-sm text-gray-500">Memuat grafik...</p>}>
          <PerformancePage />
        </Suspense>
      )}
      {page === 'equipment' && <EquipmentPage />}
      {page === 'fui' && can('fui', 'view') && <FuiPage />}
      {page === 'sugfui' && can('sugfui', 'view') && <SugFuiPage />}
      {page === 'fureport' && can('fureport', 'view') && <SugReportPage />}
      {page === 'fuigenerate' && can('fuigenerate', 'view') && <FuiGeneratePage />}
      {page === 'project' && can('project', 'view') && <ProjectPage />}
      {page === 'activity' && <ActivityPage />}
      {page === 'bomak' && can('bomak', 'view') && <SafetyPage />}
      {page === 'timeline' && can('timeline', 'view') && <TimelinePage />}
      {page === 'staging' && can('staging', 'view') && <StagingPage />}
      {page === 'mom' && can('mom', 'view') && <MomPage />}
      {page === 'mom2' && can('mom2', 'view') && <Mom2Page />}
      {page === 'riwayat' && can('riwayat', 'view') && <RiwayatPage />}
      {page === 'ppm' && can('ppm', 'view') && <PpmPage />}
      {page === 'measurement' && can('measurement', 'view') && <MeasurementPage />}
      {page === 'hourmeter' && can('hourmeter', 'view') && <HourmeterPage />}
      {page === 'yazu_lighting' && can('yazu_lighting', 'view') && <YazuPage />}
      {page === 'yazudc_lighting' && can('yazudc_lighting', 'view') && <YazuDailyCheckPage />}
      {page === 'yazupumping' && can('yazupumping', 'view') && <YazuPumpingPage />}
      {page === 'yazupumpingdc' && can('yazupumpingdc', 'view') && <YazuPumpingDcPage />}
      {page === 'ewacs' && can('ewacs', 'view') && <EwacsPage />}
      {page === 'tarsupport' && can('tarsupport', 'view') && <TarSupportPage />}
      {page === 'ss' && can('ss', 'view') && <SsPage />}
      {page === 'ssab' && can('ssab', 'view') && <SsAbPage />}
      {page === 'glandpacking' && <GlandPackingPage />}
      {page === 'proker' && can('proker', 'view') && <ProkerPage />}
      {page === 'prokerbooster' && can('prokerbooster', 'view') && <ProkerBoosterPage />}
      {page === 'prokerinjector' && can('prokerinjector', 'view') && <ProkerInjectorPage />}
      {page === 'prokerthermo' && can('prokerthermo', 'view') && <ProkerThermostatPage />}
      {page === 'prokerpanel' && can('prokerpanel', 'view') && <ProkerPanelPage />}
      {page === 'prokerexhaust' && can('prokerexhaust', 'view') && <ProkerExhaustPage />}
      {page === 'prokerexhaustmits' && can('prokerexhaustmits', 'view') && <ProkerExhaustMitsuraPage />}
      {page === 'prokerfandrebb' && can('prokerfandrebb', 'view') && <ProkerFanDriveRebbPage />}
      {page === 'prokerfandpompa' && can('prokerfandpompa', 'view') && <ProkerFanPompaPage />}
      {page === 'prokergmc' && can('prokergmc', 'view') && <ProkerGmcPage />}
      {page === 'prokerfsbooster' && can('prokerfsbooster', 'view') && <ProkerFireSupBoosterPage />}
      {page === 'prokerfsprimer' && can('prokerfsprimer', 'view') && <ProkerFireSupPrimerPage />}
      {page === 'prokerponton' && can('prokerponton', 'view') && <ProkerPontonPage />}
      {page === 'prokersummary' && can('prokersummary', 'view') && <ProkerSummaryPage />}
      {page === 'manpower' && can('manpower', 'view') && <ManpowerPage />}
      {page === 'manpowermanage' && can('manpowermanage', 'view') && <ManpowerGroupPage />}
      {page === 'import' && <ImportPage />}
      {page === 'users' && me.role === 'admin' && <UsersPage />}
      {page === 'audit' && me.role === 'admin' && <AuditPage />}
    </Layout>
  )
}

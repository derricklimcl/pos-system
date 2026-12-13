import { useState } from 'react'
import { useDb, resetDemo } from './lib/store'
import type { Staff } from './lib/types'
import { can, roleOf } from './lib/roles'
import { Login } from './screens/Login'
import { Sell } from './screens/Sell'
import { Sales } from './screens/Sales'
import { Products } from './screens/Products'
import { Report } from './screens/Report'
import { Settings } from './screens/Settings'
import { TillScreen } from './screens/TillScreen'
import { Outlets } from './screens/Outlets'
import { useCloudSync } from './lib/useCloudSync'

type Tab = 'outlets' | 'sell' | 'till' | 'sales' | 'products' | 'report' | 'settings'

const tabIcon: Record<Tab, string> = { sell: '🛒', till: '💵', sales: '🧾', products: '📦', report: '📊', settings: '⚙️', outlets: '🏬' }
const shortLabel: Partial<Record<Tab, string>> = { report: 'Report', outlets: 'Outlets' }

export default function App() {
  const db = useDb()
  const [user, setUser] = useState<Staff | null>(null)
  const [tab, setTab] = useState<Tab>('sell')
  const merchant = user && db.merchants.find((m) => m.id === user.merchantId)

  if (!user || !merchant) return <Login onLogin={(s) => { setUser(s); setTab('sell') }} onReset={resetDemo} />
  return <Shell merchantId={merchant.id} user={user} tab={tab} setTab={setTab} onLogout={() => setUser(null)} />
}

function Shell({ merchantId, user, tab, setTab, onLogout }: { merchantId: string; user: Staff; tab: Tab; setTab: (t: Tab) => void; onLogout: () => void }) {
  const db = useDb()
  const merchant = db.merchants.find((m) => m.id === merchantId)!
  const sync = useCloudSync(merchantId)

  const tabs: [Tab, string, boolean][] = [
    ['sell', 'Sell', true],
    ['till', 'Till', can(merchant, user, 'manage_till')],
    ['sales', 'Sales', true],
    ['products', 'Products', can(merchant, user, 'manage_products')],
    ['report', 'Day report', can(merchant, user, 'view_reports')],
    ['settings', 'Settings', can(merchant, user, 'manage_settings')],
    ['outlets', 'All outlets', sync.linked && sync.link?.role !== 'device' && can(merchant, user, 'view_reports')],
  ]
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{merchant.name}</div>
        <nav className="top-nav">
          {tabs.filter((t) => t[2]).map(([id, label]) => (
            <button key={id} className={tab === id ? 'tab active' : 'tab'} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        {sync.linked && (
          <button className={sync.link?.lastError || !sync.online ? 'sync warn' : 'sync'} onClick={sync.syncNow}
            title={sync.link?.lastError ?? (sync.link?.lastSync ? `Last synced ${new Date(sync.link.lastSync).toLocaleTimeString('en-MY')}` : '')}>
            {!sync.online ? `Offline${sync.pending ? `, ${sync.pending} to upload` : ''}` : sync.busy ? 'Syncing…' : sync.link?.lastError ? 'Sync problem, tap to retry' : sync.pending ? `${sync.pending} to upload` : 'Online'}
          </button>
        )}
        <div className="who">
          {user.name} <span className="muted role">({roleOf(merchant, user)?.name ?? user.role})</span>
          <button className="link" onClick={onLogout}>Log out</button>
        </div>
      </header>
      <main>
        {tab === 'sell' && <Sell merchant={merchant} user={user} />}
        {tab === 'till' && <TillScreen merchant={merchant} user={user} />}
        {tab === 'sales' && <Sales merchant={merchant} user={user} />}
        {tab === 'products' && <Products merchant={merchant} />}
        {tab === 'report' && <Report merchant={merchant} />}
        {tab === 'settings' && <Settings merchant={merchant} />}
        {tab === 'outlets' && <Outlets />}
      </main>
      {/* Phones: the same tabs as a bar at the bottom, where the thumb reaches. */}
      <nav className="bottom-nav">
        {tabs.filter((t) => t[2]).map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            <span className="bn-icon" aria-hidden>{tabIcon[id]}</span>{shortLabel[id] ?? label}
          </button>
        ))}
      </nav>
    </div>
  )
}

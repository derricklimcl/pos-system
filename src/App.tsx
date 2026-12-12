import { useState } from 'react'
import { useDb, resetDemo } from './lib/store'
import type { Staff } from './lib/types'
import { Login } from './screens/Login'
import { Sell } from './screens/Sell'
import { Sales } from './screens/Sales'
import { Products } from './screens/Products'
import { Report } from './screens/Report'
import { Settings } from './screens/Settings'
import { TillScreen } from './screens/TillScreen'

type Tab = 'sell' | 'till' | 'sales' | 'products' | 'report' | 'settings'

export default function App() {
  const db = useDb()
  const [user, setUser] = useState<Staff | null>(null)
  const [tab, setTab] = useState<Tab>('sell')
  const merchant = user && db.merchants.find((m) => m.id === user.merchantId)

  if (!user || !merchant) return <Login onLogin={(s) => { setUser(s); setTab('sell') }} onReset={resetDemo} />

  const isManager = user.role !== 'cashier'
  const tabs: [Tab, string, boolean][] = [
    ['sell', 'Sell', true],
    ['till', 'Till', true],
    ['sales', 'Sales', true],
    ['products', 'Products', isManager],
    ['report', 'Day report', isManager],
    ['settings', 'Settings', isManager],
  ]
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">{merchant.name}</div>
        <nav>
          {tabs.filter((t) => t[2]).map(([id, label]) => (
            <button key={id} className={tab === id ? 'tab active' : 'tab'} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        <div className="who">
          {user.name} <span className="muted">({user.role})</span>
          <button className="link" onClick={() => setUser(null)}>Log out</button>
        </div>
      </header>
      <main>
        {tab === 'sell' && <Sell merchant={merchant} user={user} />}
        {tab === 'till' && <TillScreen merchant={merchant} user={user} />}
        {tab === 'sales' && <Sales merchant={merchant} user={user} />}
        {tab === 'products' && <Products merchant={merchant} />}
        {tab === 'report' && <Report merchant={merchant} />}
        {tab === 'settings' && <Settings merchant={merchant} />}
      </main>
    </div>
  )
}

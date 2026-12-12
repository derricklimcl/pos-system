import { useMemo, useState } from 'react'
import { getDb, update, useDb } from '../lib/store'
import type { Merchant, OpenOrder, OrderType, Sale, Staff } from '../lib/types'
import { fmt, parseRM } from '../lib/money'
import { openTill, openTillFor, SaleError } from '../lib/sales'
import { uid } from '../lib/id'
import { Modal } from '../components/Modal'
import { printReceipt, Receipt } from '../components/Receipt'
import { OrderView } from './OrderView'
import { lineTotal } from '../lib/cart'
import { can } from '../lib/roles'

/** The selling area: open the till, then the table map (F&B) or straight to the order screen (retail). */
export function Sell({ merchant, user }: { merchant: Merchant; user: Staff }) {
  const db = useDb()
  const till = openTillFor(db, merchant.id)
  const [order, setOrder] = useState<OpenOrder | null>(null)
  const [done, setDone] = useState<Sale | null>(null)

  if (!till) {
    return can(merchant, user, 'manage_till') ? <OpenTill merchant={merchant} user={user} />
      : <div className="center narrow"><h2>Till is closed</h2><p className="muted">Ask a cashier or manager to open the till before taking orders.</p></div>
  }

  const newOrder = (tableId: string | null, label: string, orderType: OrderType): OpenOrder =>
    ({ id: uid(), merchantId: merchant.id, tableId, label, orderType, lines: [], openedAt: new Date().toISOString(), openedBy: user.name })

  const receipt = done && (
    <Modal title="Sale complete" onClose={() => setDone(null)}>
      {done.change > 0 && <div className="change">Change: {fmt(done.change)}</div>}
      <Receipt sale={done} merchant={getDb().merchants.find((m) => m.id === done.merchantId)!} />
      <div className="modal-actions">
        <button className="secondary" onClick={printReceipt}>Print receipt</button>
        <button className="primary" onClick={() => setDone(null)}>Done</button>
      </div>
    </Modal>
  )

  if (!merchant.features.tables) {
    return (
      <>
        <OrderView key={done?.id ?? 'counter'} merchant={merchant} user={user} order={newOrder(null, 'Counter', 'counter')} autosave={false}
          onPaid={setDone} />
        {receipt}
      </>
    )
  }

  if (order) {
    return <OrderView key={order.id} merchant={merchant} user={user} order={order} autosave
      onBack={() => setOrder(null)} onPaid={(s) => { setOrder(null); setDone(s) }} />
  }
  return (
    <>
      <Floor merchant={merchant}
        onOpen={(o) => setOrder(o)}
        onNew={(tableId, label, type) => setOrder(newOrder(tableId, label, type))} />
      {receipt}
    </>
  )
}

function Floor({ merchant, onOpen, onNew }: {
  merchant: Merchant; onOpen: (o: OpenOrder) => void; onNew: (tableId: string | null, label: string, t: OrderType) => void
}) {
  const db = useDb()
  const tables = useMemo(() => db.tables.filter((t) => t.merchantId === merchant.id), [db.tables, merchant.id])
  const sections = [...new Set(tables.map((t) => t.section))]
  const [section, setSection] = useState(sections[0] ?? '')
  const orders = db.openOrders.filter((o) => o.merchantId === merchant.id)
  const takeaways = orders.filter((o) => !o.tableId)
  const now = Date.now()
  const mins = (iso: string) => Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))

  return (
    <div className="floor">
      <div className="floor-bar">
        <div className="segs">
          {sections.map((s) => <button key={s} className={section === s ? 'seg active' : 'seg'} onClick={() => setSection(s)}>{s}</button>)}
        </div>
        <span className="muted small">{orders.filter((o) => o.tableId).length} tables open</span>
        <button className="primary" onClick={() => onNew(null, `Takeaway ${takeaways.length + 1}`, 'takeaway')}>+ Takeaway / Counter</button>
      </div>
      {takeaways.length > 0 && (
        <div className="held">
          {takeaways.map((o) => (
            <button key={o.id} className="held-card" onClick={() => onOpen(o)}>
              <strong>{o.label}</strong><span>{fmt(o.lines.reduce((s, l) => s + lineTotal(l), 0))}</span>
            </button>
          ))}
        </div>
      )}
      <div className="tables">
        {tables.filter((t) => t.section === section).map((t) => {
          const o = orders.find((x) => x.tableId === t.id)
          return (
            <button key={t.id} className={o ? 'table-btn busy' : 'table-btn'}
              onClick={() => (o ? onOpen(o) : onNew(t.id, t.name, 'dine_in'))}>
              <span className="t-name">{t.name}</span>
              {o && <span className="t-amt">{fmt(o.lines.reduce((s, l) => s + lineTotal(l), 0))}</span>}
              {o && <span className="t-time">{mins(o.openedAt)} min</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function OpenTill({ merchant, user }: { merchant: Merchant; user: Staff }) {
  const [float, setFloat] = useState('')
  const [error, setError] = useState('')
  const amt = parseRM(float || '0')
  const open = () => {
    try { update((d) => openTill(d, merchant.id, user, amt ?? 0)) } catch (e) { if (e instanceof SaleError) setError(e.message); else throw e }
  }
  return (
    <div className="center narrow">
      <h2>Open till</h2>
      <p className="muted">Count the cash in the drawer before the first sale.</p>
      <label>Opening cash (float), RM<input autoFocus inputMode="decimal" value={float} placeholder="0.00" onChange={(e) => setFloat(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && amt !== null && open()} /></label>
      {error && <div className="error">{error}</div>}
      <button className="primary big wide" disabled={amt === null} onClick={open}>Open till</button>
    </div>
  )
}

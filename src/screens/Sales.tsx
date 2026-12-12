import { useMemo, useState } from 'react'
import { update, useDb } from '../lib/store'
import type { Merchant, Sale, Staff } from '../lib/types'
import { fmt } from '../lib/money'
import { localDate, SaleError, voidSale } from '../lib/sales'
import { Modal } from '../components/Modal'
import { printReceipt, Receipt } from '../components/Receipt'

export function Sales({ merchant, user }: { merchant: Merchant; user: Staff }) {
  const db = useDb()
  const [date, setDate] = useState(localDate(new Date().toISOString()))
  const [open, setOpen] = useState<Sale | null>(null)
  const sales = useMemo(() => db.sales.filter((s) => s.merchantId === merchant.id && localDate(s.createdAt) === date), [db.sales, merchant.id, date])
  const current = open && db.sales.find((s) => s.id === open.id)

  return (
    <div className="page">
      <div className="page-head">
        <h2>Sales</h2>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      {!sales.length ? <p className="muted">No sales on this day.</p> : (
        <table className="table">
          <thead><tr><th>Time</th><th>Receipt</th><th>Cashier</th><th>Items</th><th>Paid by</th><th className="num">Total</th><th /></tr></thead>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id} className={s.status === 'voided' ? 'voided' : ''} onClick={() => setOpen(s)}>
                <td>{new Date(s.createdAt).toLocaleTimeString('en-MY', { hour: '2-digit', minute: '2-digit' })}</td>
                <td>{s.number}</td>
                <td>{s.cashierName}</td>
                <td>{s.lines.reduce((a, l) => a + l.qty, 0)}</td>
                <td>{[...new Set(s.payments.map((p) => p.name))].join(' + ')}</td>
                <td className="num">{fmt(s.total)}</td>
                <td>{s.status === 'voided' ? <span className="badge red">Voided</span> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {current && <SaleDetail sale={current} merchant={merchant} user={user} onClose={() => setOpen(null)} />}
    </div>
  )
}

function SaleDetail({ sale, merchant, user, onClose }: { sale: Sale; merchant: Merchant; user: Staff; onClose: () => void }) {
  const [voiding, setVoiding] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const canVoid = user.role !== 'cashier' && sale.status === 'completed'
  const doVoid = () => {
    try { update((d) => voidSale(d, sale.id, user, reason.trim())); setVoiding(false) } catch (e) { if (e instanceof SaleError) setError(e.message); else throw e }
  }
  return (
    <Modal title={`Receipt ${sale.number}`} onClose={onClose}>
      <Receipt sale={sale} merchant={merchant} />
      {voiding && (
        <div>
          <div className="mod-title">Reason for void</div>
          <div className="mod-opts">{merchant.voidReasons.map((r) => <button key={r} className={reason === r ? 'opt on' : 'opt'} onClick={() => setReason(r)}>{r}</button>)}</div>
          <label>Other reason<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <p className="muted small">Stock goes back and the sale drops out of the day's totals. The record is kept.</p>
          {error && <div className="error">{error}</div>}
        </div>
      )}
      <div className="modal-actions">
        {canVoid && !voiding && <button className="danger" onClick={() => setVoiding(true)}>Void sale</button>}
        {voiding && <button className="danger" disabled={!reason.trim()} onClick={doVoid}>Confirm void</button>}
        {!canVoid && sale.status === 'completed' && <span className="muted small">Ask an owner or manager to void.</span>}
        <button className="secondary" onClick={printReceipt}>Print</button>
      </div>
    </Modal>
  )
}

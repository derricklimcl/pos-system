import { useMemo, useState } from 'react'
import { update, useDb } from '../lib/store'
import type { Merchant, Sale, Staff } from '../lib/types'
import { fmt } from '../lib/money'
import { localDate, refundSale, SaleError, voidSale } from '../lib/sales'
import { can } from '../lib/roles'
import type { PaymentType } from '../lib/types'
import { Modal } from '../components/Modal'
import { coinHolds, runLezeki } from '../lib/lezeki'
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
                <td>{s.status === 'voided' ? <span className="badge red">Voided</span> : s.kind === 'refund' ? <span className="badge red">Refund</span> : s.refundedBy ? <span className="badge">Refunded</span> : ''}</td>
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
  const [refunding, setRefunding] = useState(false)
  const [via, setVia] = useState<PaymentType>(merchant.paymentTypes.find((p) => p.kind === 'cash') ?? merchant.paymentTypes[0])
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const canVoid = can(merchant, user, 'void_sales') && sale.status === 'completed' && sale.kind !== 'refund' && !sale.refundedBy
  // A refund gives the whole bill back in money, so a bill partly paid with Lezeki coins is voided instead.
  const paidWithCoins = coinHolds(sale.payments).length > 0
  const canRefund = can(merchant, user, 'issue_refunds') && sale.status === 'completed' && sale.kind !== 'refund' && !sale.refundedBy && !paidWithCoins
  const doRefund = () => {
    try {
      update((d) => refundSale(d, sale.id, user, reason.trim(), { typeId: via.id, name: via.name, kind: via.kind, rounding: via.rounding, amount: 0 }).db)
      setRefunding(false)
      void runLezeki(merchant.id)
    } catch (e) { if (e instanceof SaleError) setError(e.message); else throw e }
  }
  const doVoid = () => {
    try { update((d) => voidSale(d, sale.id, user, reason.trim())); setVoiding(false); void runLezeki(merchant.id) } catch (e) { if (e instanceof SaleError) setError(e.message); else throw e }
  }
  return (
    <Modal title={`Receipt ${sale.number}`} onClose={onClose}>
      <Receipt sale={sale} merchant={merchant} />
      {sale.refundedBy && <p className="muted">This sale was refunded.</p>}
      {sale.lezeki && <p className="muted small">{lezekiLine(sale)}</p>}
      {paidWithCoins && sale.status === 'completed' && <p className="muted small">Paid partly with Lezeki coins: to undo it, void the sale (the coins go back to the customer).</p>}
      {sale.kind === 'refund' && <p className="muted">Refund: {sale.refundReason}</p>}
      {refunding && (
        <div>
          <p className="muted small">Gives back {`RM ${(sale.total / 100).toFixed(2)}`}, puts the stock back, and shows on today's report and till. Use void instead for a mistake made today.</p>
          <div className="mod-title">Refund paid by</div>
          <div className="mod-opts">{merchant.paymentTypes.filter((p) => p.active).map((p) => <button key={p.id} className={via.id === p.id ? 'opt on' : 'opt'} onClick={() => setVia(p)}>{p.name}</button>)}</div>
          <label>Reason<input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer returned item" /></label>
          {error && <div className="error">{error}</div>}
        </div>
      )}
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
        {canVoid && !voiding && !refunding && <button className="danger" onClick={() => setVoiding(true)}>Void sale</button>}
        {canRefund && !voiding && !refunding && <button className="danger" onClick={() => setRefunding(true)}>Refund</button>}
        {refunding && <button className="danger" disabled={!reason.trim()} onClick={doRefund}>Confirm refund</button>}
        {voiding && <button className="danger" disabled={!reason.trim()} onClick={doVoid}>Confirm void</button>}
        {!canVoid && !canRefund && sale.status === 'completed' && sale.kind !== 'refund' && !sale.refundedBy && <span className="muted small">Ask a supervisor or manager to void or refund.</span>}
        <button className="secondary" onClick={printReceipt}>Print</button>
      </div>
    </Modal>
  )
}

/** What happened with Lezeki coins for this sale, in plain words. */
function lezekiLine(sale: Sale) {
  const z = sale.lezeki!
  const who = z.name || z.member
  if (z.error) return `Lezeki (${who}): ${z.error}`
  if (sale.status === 'voided' || sale.refundedBy) return z.voided ? `Lezeki (${who}): coins for this sale were undone.` : `Lezeki (${who}): undoing the coins, sent when online.`
  return z.earned ? `Lezeki: ${who} earned ${Number(z.earned).toLocaleString()} coins.` : `Lezeki (${who}): coins will be added when online.`
}

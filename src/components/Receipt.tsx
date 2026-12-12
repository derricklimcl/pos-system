import type { Merchant, Sale } from '../lib/types'
import { fmt } from '../lib/money'
import { unitWithMods } from '../lib/cart'

const orderLabel = { counter: 'Counter', dine_in: 'Dine-in', takeaway: 'Takeaway' }

export function Receipt({ sale, merchant }: { sale: Sale; merchant: Merchant }) {
  const row = (label: string, v: number, bold = false) =>
    <div className={bold ? 'r-row bold' : 'r-row'}><span>{label}</span><span>{fmt(v)}</span></div>
  return (
    <div className="receipt" id="receipt">
      <div className="r-center bold">{merchant.name}</div>
      <div className="r-center">{merchant.address}</div>
      {merchant.phone && <div className="r-center">Tel {merchant.phone}</div>}
      {merchant.taxRegNo && <div className="r-center">SST No: {merchant.taxRegNo}</div>}
      {sale.status === 'voided' && <div className="r-center bold void">*** VOIDED ***</div>}
      {sale.kind === 'refund' && <div className="r-center bold void">*** REFUND ***</div>}
      <hr />
      <div>Receipt: {sale.number}</div>
      <div>{new Date(sale.createdAt).toLocaleString('en-MY')}</div>
      <div>Cashier: {sale.cashierName} · {orderLabel[sale.orderType]}{sale.tableNo ? ` · Table ${sale.tableNo}` : ''}</div>
      {sale.pax ? <div>Pax: {sale.pax}</div> : null}
      {sale.memberRef && <div>Member: {sale.memberRef}</div>}
      <hr />
      {sale.lines.map((l, i) => (
        <div key={i}>
          <div className="r-row"><span>{l.qty} x {l.name}</span><span>{fmt(l.qty * unitWithMods(l))}</span></div>
          {l.modifiers?.map((m, k) => <div key={k} className="muted">&nbsp;&nbsp;+ {m.name}{m.price ? ` (${fmt(m.price)})` : ''}</div>)}
          {l.discount > 0 && <div className="r-row muted"><span>&nbsp;&nbsp;Discount</span><span>-{fmt(l.discount)}</span></div>}
          {l.note && <div className="muted">&nbsp;&nbsp;* {l.note}</div>}
        </div>
      ))}
      <hr />
      {row('Subtotal', sale.subtotal)}
      {sale.billDiscount > 0 && row(sale.discountName ?? 'Discount', -sale.billDiscount)}
      {sale.serviceCharge > 0 && row(`Service charge (${merchant.serviceCharge}%)`, sale.serviceCharge)}
      {sale.tax > 0 && row(merchant.taxInclusive ? `Incl. SST ${merchant.taxRate}%` : `SST ${merchant.taxRate}%`, sale.tax)}
      {sale.rounding !== 0 && row('Rounding', sale.rounding)}
      {row('TOTAL', sale.total, true)}
      <hr />
      {sale.payments.map((p, i) => <div key={i}>{row(p.name + (p.reference ? ` (${p.reference})` : ''), p.amount)}</div>)}
      {sale.change > 0 && row('Change', sale.change)}
      {sale.status === 'voided' && <div className="muted">Voided by {sale.voidedBy}: {sale.voidReason}</div>}
      <hr />
      <div className="r-center">{merchant.receiptFooter}</div>
    </div>
  )
}

export function printReceipt() {
  document.body.classList.add('printing-receipt')
  window.print()
  setTimeout(() => document.body.classList.remove('printing-receipt'), 500)
}

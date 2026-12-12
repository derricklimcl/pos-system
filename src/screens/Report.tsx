import { useMemo, useState } from 'react'
import { useDb } from '../lib/store'
import type { Merchant } from '../lib/types'
import { fmt } from '../lib/money'
import { dayReport, localDate, monthToDate, salesCsv, toCsv } from '../lib/sales'

export function Report({ merchant }: { merchant: Merchant }) {
  const db = useDb()
  const [date, setDate] = useState(localDate(new Date().toISOString()))
  const r = useMemo(() => dayReport(db, merchant.id, date), [db, merchant.id, date])
  const lowStock = db.products.filter((p) => p.merchantId === merchant.id && p.active && p.trackStock && p.stock <= p.lowStockAt)
  const maxHour = Math.max(...r.byHour, 1)
  const mtd = monthToDate(db, merchant.id, date)
  const [copied, setCopied] = useState('')
  const itemsCsv = () => toCsv([['Item', 'Qty', 'Net sales (RM)'], ...r.topItems.map((i) => [i.name, i.qty, (i.amount / 100).toFixed(2)])])
  // Downloads are blocked in some embedded viewers, so a Copy button is offered as well.
  const download = (name: string, csv: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = name
    a.click()
  }
  const copy = async (label: string, csv: string) => {
    try { await navigator.clipboard.writeText(csv); setCopied(label) } catch { setCopied('Copy was blocked by the browser') }
  }
  const hours = r.byHour.map((v, h) => ({ h, v })).filter(({ h, v }) => v > 0 || (h >= 7 && h <= 22))

  return (
    <div className="page report">
      <div className="page-head">
        <h2>Day report</h2>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button className="secondary" onClick={() => window.print()}>Print</button>
        <button className="secondary" onClick={() => download(`sales-${date}.csv`, salesCsv(db, merchant.id, date))}>Download sales CSV</button>
        <button className="secondary" onClick={() => copy('Sales CSV copied', salesCsv(db, merchant.id, date))}>Copy sales CSV</button>
        <button className="secondary" onClick={() => copy('Items CSV copied', itemsCsv())}>Copy items CSV</button>
        {copied && <span className="muted small">{copied}</span>}
      </div>
      {merchant.monthlyTarget > 0 && (
        <div className="card target">
          <div className="r-row"><strong>Monthly target</strong><span>{fmt(mtd)} of {fmt(merchant.monthlyTarget)} ({Math.round((mtd / merchant.monthlyTarget) * 100)}%)</span></div>
          <div className="progress"><span style={{ width: `${Math.min(100, (mtd / merchant.monthlyTarget) * 100)}%` }} /></div>
        </div>
      )}
      <div className="stats">
        <div className="stat"><span className="muted">Net sales</span><strong>{fmt(r.net)}</strong></div>
        <div className="stat"><span className="muted">Bills</span><strong>{r.count}</strong></div>
        <div className="stat"><span className="muted">Average per bill</span><strong>{fmt(r.avgPerBill)}</strong></div>
        {merchant.features.tables && <div className="stat"><span className="muted">Pax</span><strong>{r.pax}</strong></div>}
        {merchant.features.tables && <div className="stat"><span className="muted">Average per pax</span><strong>{r.pax ? fmt(r.avgPerPax) : '-'}</strong></div>}
        <div className="stat"><span className="muted">Voids / refunds</span><strong>{r.voidCount} / {r.refundCount}</strong></div>
      </div>
      <div className="cols">
        <div className="card">
          <h3>Totals</h3>
          <div className="r-row"><span>Item sales (after item discounts)</span><span>{fmt(r.gross)}</span></div>
          <div className="r-row"><span>Bill discounts</span><span>{fmt(-r.discounts)}</span></div>
          {r.serviceCharge > 0 && <div className="r-row"><span>Service charge</span><span>{fmt(r.serviceCharge)}</span></div>}
          <div className="r-row"><span>SST {merchant.taxInclusive ? '(included)' : ''}</span><span>{fmt(r.tax)}</span></div>
          <div className="r-row"><span>Cash rounding</span><span>{fmt(r.rounding)}</span></div>
          {r.refundCount > 0 && <div className="r-row"><span>Refunds ({r.refundCount})</span><span>{fmt(r.refunds)}</span></div>}
          <div className="r-row bold"><span>Net sales</span><span>{fmt(r.net)}</span></div>
          <h3>By payment method</h3>
          {Object.keys(r.byMethod).length === 0 && <p className="muted">No payments.</p>}
          {Object.entries(r.byMethod).map(([m, v]) => (
            <div key={m} className="r-row"><span>{m}</span><span>{fmt(v)}</span></div>
          ))}
          <p className="muted small">Cash is what should be in the drawer from sales (cash received minus change).</p>
        </div>
        <div className="card">
          <h3>By category</h3>
          {r.byCategory.map((c) => <div key={c.name} className="r-row"><span>{c.name}</span><span>{fmt(c.amount)}</span></div>)}
          <h3>Sales by hour</h3>
          <div className="bars">
            {hours.map(({ h, v }) => (
              <div key={h} className="bar-row">
                <span className="bar-label">{String(h).padStart(2, '0')}:00</span>
                <span className="bar-track"><span className="bar" style={{ width: `${(v / maxHour) * 100}%` }} /></span>
                <span className="bar-val">{v ? fmt(v) : ''}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>Items sold</h3>
          {!r.topItems.length && <p className="muted">Nothing sold.</p>}
          <table className="table compact">
            <tbody>{r.topItems.map((i) => <tr key={i.name}><td>{i.name}</td><td className="num">{i.qty}</td><td className="num">{fmt(i.amount)}</td></tr>)}</tbody>
          </table>
          {merchant.features.stock && (
            <>
              <h3>Low stock now</h3>
              {!lowStock.length ? <p className="muted">All items above their low-stock level.</p> :
                lowStock.map((p) => <div key={p.id} className="r-row"><span>{p.name}</span><span className="badge red">{p.stock} left</span></div>)}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

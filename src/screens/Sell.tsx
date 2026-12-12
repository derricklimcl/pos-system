import { useMemo, useRef, useState } from 'react'
import { getDb, update, useDb } from '../lib/store'
import type { Merchant, OrderType, Payment, PaymentMethod, Product, Sale, SaleLine, Staff } from '../lib/types'
import { computeTotals, paymentLabel } from '../lib/cart'
import { fmt, parseRM } from '../lib/money'
import { completeSale, SaleError } from '../lib/sales'
import { Modal } from '../components/Modal'
import { printReceipt, Receipt } from '../components/Receipt'

export function Sell({ merchant, user }: { merchant: Merchant; user: Staff }) {
  const db = useDb()
  const products = useMemo(() => db.products.filter((p) => p.merchantId === merchant.id && p.active), [db.products, merchant.id])
  const categories = useMemo(() => db.categories.filter((c) => c.merchantId === merchant.id), [db.categories, merchant.id])
  const [cat, setCat] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [lines, setLines] = useState<SaleLine[]>([])
  const [billDiscount, setBillDiscount] = useState(0)
  const [orderType, setOrderType] = useState<OrderType>(merchant.features.tables ? 'dine_in' : 'counter')
  const [tableNo, setTableNo] = useState('')
  const [memberRef, setMemberRef] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [showDiscount, setShowDiscount] = useState(false)
  const [paying, setPaying] = useState(false)
  const [done, setDone] = useState<Sale | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const shown = products.filter((p) => {
    const q = query.trim().toLowerCase()
    if (q) return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode === q
    return !cat || p.categoryId === cat
  })
  const totals = computeTotals(lines, billDiscount, merchant, false)
  const colorOf = (p: Product) => categories.find((c) => c.id === p.categoryId)?.color ?? '#64748b'

  const add = (p: Product) => {
    const inCart = lines.find((l) => l.productId === p.id)?.qty ?? 0
    if (merchant.features.stock && p.trackStock && inCart + 1 > p.stock) setNotice(`Only ${p.stock} ${p.name} left in stock.`)
    else setNotice('')
    setLines((ls) => {
      const i = ls.findIndex((l) => l.productId === p.id && !l.note && !l.discount)
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, qty: l.qty + 1 } : l))
      return [...ls, { productId: p.id, name: p.name, qty: 1, unitPrice: p.price, discount: 0 }]
    })
  }
  const setQty = (i: number, qty: number) =>
    setLines((ls) => (qty <= 0 ? ls.filter((_, j) => j !== i) : ls.map((l, j) => (j === i ? { ...l, qty, discount: Math.min(l.discount, qty * l.unitPrice) } : l))))

  // Barcode scanners type the code then press Enter.
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    const q = query.trim()
    const hit = products.find((p) => p.barcode && p.barcode === q) ?? products.find((p) => p.sku.toLowerCase() === q.toLowerCase())
    if (hit) { add(hit); setQuery('') } else if (shown.length === 1) { add(shown[0]); setQuery('') } else setNotice(`No product with code "${q}".`)
  }

  const clear = () => { setLines([]); setBillDiscount(0); setTableNo(''); setMemberRef(''); setNotice('') }

  const finish = (payments: Payment[]) => {
    try {
      let sale: Sale | null = null
      update((d) => { const r = completeSale(d, { merchant, cashier: user, lines, billDiscount, orderType, tableNo, memberRef, payments }); sale = r.sale; return r.db })
      setPaying(false); setDone(sale); clear()
    } catch (e) {
      if (e instanceof SaleError) return e.message
      throw e
    }
    return null
  }

  return (
    <div className="sell">
      <section className="catalog">
        <div className="search-row">
          <input ref={searchRef} className="search" placeholder="Search, or scan a barcode and press Enter" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
        </div>
        <div className="chips">
          <button className={!cat ? 'chip active' : 'chip'} onClick={() => setCat(null)}>All</button>
          {categories.map((c) => (
            <button key={c.id} className={cat === c.id ? 'chip active' : 'chip'} style={{ borderColor: c.color }} onClick={() => setCat(c.id)}>{c.name}</button>
          ))}
        </div>
        {notice && <div className="notice">{notice}</div>}
        <div className="grid">
          {shown.map((p) => {
            const low = merchant.features.stock && p.trackStock && p.stock <= p.lowStockAt
            return (
              <button key={p.id} className="tile" style={{ borderTopColor: colorOf(p) }} onClick={() => add(p)}>
                <span className="tile-name">{p.name}</span>
                <span className="tile-price">{fmt(p.price)}</span>
                {merchant.features.stock && p.trackStock && <span className={low ? 'tile-stock low' : 'tile-stock'}>{p.stock} left</span>}
              </button>
            )
          })}
          {!shown.length && <p className="muted">No products match.</p>}
        </div>
      </section>

      <aside className="cart">
        <div className="order-type">
          {merchant.features.tables &&
            (['dine_in', 'takeaway'] as OrderType[]).map((t) => (
              <button key={t} className={orderType === t ? 'seg active' : 'seg'} onClick={() => setOrderType(t)}>{t === 'dine_in' ? 'Dine-in' : 'Takeaway'}</button>
            ))}
          {merchant.features.tables && orderType === 'dine_in' &&
            <input className="table-no" placeholder="Table" value={tableNo} onChange={(e) => setTableNo(e.target.value)} />}
        </div>
        <div className="lines">
          {!lines.length && <p className="muted empty">Tap a product to add it.</p>}
          {lines.map((l, i) => (
            <div key={i} className="line">
              <button className="line-main" onClick={() => setEditing(i)}>
                <span>{l.name}{l.note && <small className="muted"> · {l.note}</small>}</span>
                <span>{fmt(l.qty * l.unitPrice - l.discount)}{l.discount > 0 && <small className="muted"> (-{fmt(l.discount)})</small>}</span>
              </button>
              <div className="qty">
                <button onClick={() => setQty(i, l.qty - 1)} aria-label="Less">−</button>
                <span>{l.qty}</span>
                <button onClick={() => setQty(i, l.qty + 1)} aria-label="More">+</button>
              </div>
            </div>
          ))}
        </div>
        <div className="member">
          <input placeholder="Reward Wallet member (phone or ID), optional" value={memberRef} onChange={(e) => setMemberRef(e.target.value)} />
        </div>
        <div className="sums">
          <div className="r-row"><span>Subtotal</span><span>{fmt(totals.subtotal)}</span></div>
          {totals.billDiscount > 0 && <div className="r-row"><span>Bill discount</span><span>-{fmt(totals.billDiscount)}</span></div>}
          {totals.serviceCharge > 0 && <div className="r-row"><span>Service charge</span><span>{fmt(totals.serviceCharge)}</span></div>}
          {totals.tax > 0 && <div className="r-row"><span>{merchant.taxInclusive ? 'Incl. SST' : 'SST'} {merchant.taxRate}%</span><span>{fmt(totals.tax)}</span></div>}
          <div className="r-row total"><span>Total</span><span>{fmt(totals.total)}</span></div>
        </div>
        <div className="cart-actions">
          <button className="secondary" disabled={!lines.length} onClick={clear}>Clear</button>
          <button className="secondary" disabled={!lines.length} onClick={() => setShowDiscount(true)}>Discount</button>
          <button className="primary big" disabled={!lines.length} onClick={() => setPaying(true)}>Charge {fmt(totals.total)}</button>
        </div>
      </aside>

      {editing !== null && lines[editing] && (
        <LineEditor line={lines[editing]} onClose={() => setEditing(null)}
          onSave={(l) => { setLines((ls) => ls.map((x, j) => (j === editing ? l : x))); setEditing(null) }}
          onRemove={() => { setLines((ls) => ls.filter((_, j) => j !== editing)); setEditing(null) }} />
      )}
      {showDiscount && (
        <DiscountEditor subtotal={totals.subtotal} current={billDiscount} onClose={() => setShowDiscount(false)}
          onSave={(v) => { setBillDiscount(v); setShowDiscount(false) }} />
      )}
      {paying && <PaymentDialog merchant={merchant} lines={lines} billDiscount={billDiscount} onClose={() => setPaying(false)} onPay={finish} />}
      {done && (
        <Modal title="Sale complete" onClose={() => { setDone(null); searchRef.current?.focus() }}>
          {done.change > 0 && <div className="change">Change: {fmt(done.change)}</div>}
          <Receipt sale={done} merchant={getDb().merchants.find((m) => m.id === done.merchantId)!} />
          <div className="modal-actions">
            <button className="secondary" onClick={printReceipt}>Print receipt</button>
            <button className="primary" onClick={() => { setDone(null); searchRef.current?.focus() }}>New sale</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function LineEditor({ line, onSave, onRemove, onClose }: { line: SaleLine; onSave: (l: SaleLine) => void; onRemove: () => void; onClose: () => void }) {
  const [qty, setQty] = useState(String(line.qty))
  const [disc, setDisc] = useState(line.discount ? (line.discount / 100).toFixed(2) : '')
  const [note, setNote] = useState(line.note ?? '')
  const q = parseInt(qty, 10)
  const d = disc ? parseRM(disc) : 0
  const valid = q > 0 && d !== null && d <= q * line.unitPrice
  return (
    <Modal title={line.name} onClose={onClose}>
      <label>Quantity<input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <label>Discount on this item (RM)<input inputMode="decimal" value={disc} placeholder="0.00" onChange={(e) => setDisc(e.target.value)} /></label>
      <label>Note (e.g. less sugar, no ice)<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {!valid && <div className="error">Check the quantity and discount.</div>}
      <div className="modal-actions">
        <button className="danger" onClick={onRemove}>Remove</button>
        <button className="primary" disabled={!valid} onClick={() => onSave({ ...line, qty: q, discount: d ?? 0, note: note.trim() || undefined })}>Save</button>
      </div>
    </Modal>
  )
}

function DiscountEditor({ subtotal, current, onSave, onClose }: { subtotal: number; current: number; onSave: (v: number) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'rm' | 'pct'>('rm')
  const [val, setVal] = useState(current ? (current / 100).toFixed(2) : '')
  const amount = mode === 'rm' ? parseRM(val || '0') : (() => { const p = parseFloat(val || '0'); return p >= 0 && p <= 100 ? Math.round((subtotal * p) / 100) : null })()
  return (
    <Modal title="Discount on the whole bill" onClose={onClose}>
      <div className="segs">
        <button className={mode === 'rm' ? 'seg active' : 'seg'} onClick={() => setMode('rm')}>Amount (RM)</button>
        <button className={mode === 'pct' ? 'seg active' : 'seg'} onClick={() => setMode('pct')}>Percent (%)</button>
      </div>
      <input autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder={mode === 'rm' ? '0.00' : '10'} />
      {amount !== null && <p className="muted">Takes {fmt(Math.min(amount, subtotal))} off.</p>}
      <div className="modal-actions">
        <button className="secondary" onClick={() => onSave(0)}>Remove discount</button>
        <button className="primary" disabled={amount === null} onClick={() => onSave(amount ?? 0)}>Apply</button>
      </div>
    </Modal>
  )
}

function PaymentDialog({ merchant, lines, billDiscount, onPay, onClose }: {
  merchant: Merchant; lines: SaleLine[]; billDiscount: number; onPay: (p: Payment[]) => string | null; onClose: () => void
}) {
  const [payments, setPayments] = useState<Payment[]>([])
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [amount, setAmount] = useState('')
  const [ref, setRef] = useState('')
  const [error, setError] = useState('')
  // Cash rounding applies only when the whole bill is paid in cash.
  const cashOnly = method === 'cash' && payments.every((p) => p.method === 'cash')
  const total = computeTotals(lines, billDiscount, merchant, cashOnly).total
  const paid = payments.reduce((s, p) => s + p.amount, 0)
  const due = Math.max(total - paid, 0)
  const quick = method === 'cash' ? [...new Set([due, ...[1000, 2000, 5000, 10000].filter((n) => n > due)])].slice(0, 4) : [due]

  const addPayment = (amt: number | null) => {
    setError('')
    if (!amt || amt <= 0) return setError('Enter an amount.')
    if (method !== 'cash' && amt > due) return setError('Card, QR or e-wallet cannot be more than the amount due.')
    const next = [...payments, { method, amount: amt, reference: ref.trim() || undefined }]
    setAmount(''); setRef('')
    if (next.reduce((s, p) => s + p.amount, 0) >= total) {
      const err = onPay(next)
      if (err) setError(err)
    } else setPayments(next)
  }

  return (
    <Modal title={`Payment · ${fmt(total)}`} onClose={onClose}>
      <div className="segs">
        {(Object.keys(paymentLabel) as PaymentMethod[]).map((m) => (
          <button key={m} className={method === m ? 'seg active' : 'seg'} onClick={() => setMethod(m)}>{paymentLabel[m]}</button>
        ))}
      </div>
      {payments.length > 0 && (
        <div className="paid-list">
          {payments.map((p, i) => <div key={i} className="r-row"><span>{paymentLabel[p.method]}</span><span>{fmt(p.amount)}</span></div>)}
          <div className="r-row bold"><span>Still due</span><span>{fmt(due)}</span></div>
        </div>
      )}
      <div className="quick">
        {quick.map((q) => <button key={q} className="secondary" onClick={() => addPayment(q)}>{q === due ? `Exact ${fmt(q)}` : fmt(q)}</button>)}
      </div>
      <label>Other amount (RM)
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPayment(parseRM(amount))} />
      </label>
      {method !== 'cash' && <label>Reference (approval code, optional)<input value={ref} onChange={(e) => setRef(e.target.value)} /></label>}
      <p className="muted small">{method === 'cash' ? 'Cash totals round to the nearest 5 sen.' : 'Take the payment on your card terminal or QR first, then record it here.'} To split a bill, enter part of the amount and then choose the next method.</p>
      {error && <div className="error">{error}</div>}
      <div className="modal-actions">
        {payments.length > 0 && <button className="secondary" onClick={() => setPayments([])}>Start over</button>}
        <button className="primary" disabled={parseRM(amount) === null} onClick={() => addPayment(parseRM(amount))}>Add payment</button>
      </div>
    </Modal>
  )
}

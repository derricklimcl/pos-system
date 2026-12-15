import { useEffect, useMemo, useRef, useState } from 'react'
import { update, useDb } from '../lib/store'
import type { ChosenModifier, Merchant, ModifierGroup, OpenOrder, OrderType, Payment, PaymentType, PresetDiscount, Product, Sale, SaleLine, Staff } from '../lib/types'
import { computeTotals, lineTotal, presetDiscountAmount, sameItem, unitWithMods } from '../lib/cart'
import { fmt, parseRM } from '../lib/money'
import { completeSale, discountsOn, localDate, moveOpenOrder, roundingApplies, saveOpenOrder, SaleError } from '../lib/sales'
import { can } from '../lib/roles'
import { uid } from '../lib/id'
import { Modal } from '../components/Modal'
import { QrScanner } from '../components/QrScanner'
import { LezekiVoucher } from '../components/LezekiVoucher'
import { callLezeki, coinsPayment, LezekiError, runLezeki } from '../lib/lezeki'

/** A Lezeki member found at this till. coins: their balance (100 coins = RM1). */
interface Member { phone: string; name: string; coins: number }

const shortCode = (name: string) => name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2) || name.slice(0, 2)

interface Props {
  merchant: Merchant
  user: Staff
  order: OpenOrder
  /** Table orders are saved as they change, so they survive a refresh and can be reopened. */
  autosave: boolean
  onBack?: () => void
  onPaid: (s: Sale) => void
}

export function OrderView({ merchant, user, order: initial, autosave, onBack, onPaid }: Props) {
  const db = useDb()
  const products = useMemo(() => db.products.filter((p) => p.merchantId === merchant.id && p.active), [db.products, merchant.id])
  const categories = useMemo(() => db.categories.filter((c) => c.merchantId === merchant.id), [db.categories, merchant.id])
  const [order, setOrderState] = useState<OpenOrder>(initial)
  const [cat, setCat] = useState<string | null>(categories[0]?.id ?? null)
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [discount, setDiscount] = useState<{ amount: number; name?: string; preset?: PresetDiscount } | null>(null)
  const [memberRef, setMemberRef] = useState('')
  const [member, setMember] = useState<Member | null>(null)
  const [memberMsg, setMemberMsg] = useState('')
  const [finding, setFinding] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [voucherOpen, setVoucherOpen] = useState(false)
  const linked = !!db.cloud.links[merchant.id]
  const [picking, setPicking] = useState<{ product: Product; line?: number } | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const [dialog, setDialog] = useState<'discount' | 'pay' | 'move' | 'open' | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // Phones: the order slides up over the menu instead of sitting beside it.
  const [cartOpen, setCartOpen] = useState(false)
  const lines = order.lines
  const itemCount = lines.reduce((n, l) => n + l.qty, 0)

  const setOrder = (o: OpenOrder) => {
    setOrderState(o)
    if (autosave) update((d) => saveOpenOrder(d, o))
  }
  const setLines = (f: (ls: SaleLine[]) => SaleLine[]) => setOrder({ ...order, lines: f(order.lines) })

  const shown = products.filter((p) => {
    const q = query.trim().toLowerCase()
    if (q) return p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q) || p.barcode === q
    return !cat || p.categoryId === cat
  })
  // A preset discount is worked out again as items change.
  const billDiscount = discount?.preset ? presetDiscountAmount(lines, discount.preset) : discount?.amount ?? 0
  const totals = computeTotals(lines, billDiscount, merchant, false)
  const colorOf = (p: Product) => categories.find((c) => c.id === p.categoryId)?.color ?? '#64748b'
  const groupsOf = (p: Product) => p.modifierGroupIds.map((id) => db.modifierGroups.find((g) => g.id === id)).filter(Boolean) as ModifierGroup[]

  const addLine = (p: Product, modifiers: ChosenModifier[] = [], note?: string, qty = 1) => {
    const inCart = lines.filter((l) => l.productId === p.id).reduce((s, l) => s + l.qty, 0)
    setNotice(merchant.features.stock && p.trackStock && inCart + qty > p.stock ? `Only ${p.stock} ${p.name} left in stock.` : '')
    const line: SaleLine = { productId: p.id, name: p.name, categoryId: p.categoryId, qty, unitPrice: p.price, discount: 0, modifiers: modifiers.length ? modifiers : undefined, note }
    setLines((ls) => {
      const i = ls.findIndex((l) => sameItem(l, line))
      return i >= 0 ? ls.map((l, j) => (j === i ? { ...l, qty: l.qty + qty } : l)) : [...ls, line]
    })
  }
  const tap = (p: Product) => (groupsOf(p).length ? setPicking({ product: p }) : addLine(p))
  const setQty = (i: number, qty: number) =>
    setLines((ls) => (qty <= 0 ? ls.filter((_, j) => j !== i) : ls.map((l, j) => (j === i ? { ...l, qty, discount: Math.min(l.discount, qty * unitWithMods(l)) } : l))))

  // Barcode scanners type the code then press Enter.
  const onSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return
    const q = query.trim()
    const hit = products.find((p) => p.barcode && p.barcode === q) ?? products.find((p) => p.sku.toLowerCase() === q.toLowerCase()) ?? (shown.length === 1 ? shown[0] : undefined)
    if (hit) { tap(hit); setQuery('') } else setNotice(`No product with code "${q}".`)
  }

  // Lezeki member: scan their code (camera or a handheld scanner) or type their phone number.
  const findMember = async (text: string) => {
    const t = text.trim()
    if (!t) return
    setMember(null); setMemberMsg('')
    if (!linked) { setMemberRef(t); return setMemberMsg('Put this outlet online (Settings > Cloud) to use Lezeki coins.') }
    setFinding(true)
    try {
      const r = await callLezeki('member', { posMerchantId: merchant.id, staff: user.name, member: t })
      setMember({ phone: String(r.phone), name: String(r.name), coins: Number(r.coins) })
      setMemberRef('')
    } catch (e) {
      setMemberRef(t)
      setMemberMsg(e instanceof LezekiError && !e.permanent ? `${e.message} Coins will be added when the connection is back.` : (e as Error).message)
    } finally {
      setFinding(false)
    }
  }
  const memberForSale = member?.phone ?? memberRef.trim()

  const pay = (payments: Payment[]) => {
    try {
      let sale: Sale | null = null
      update((d) => {
        const r = completeSale(d, {
          merchant, cashier: user, lines, billDiscount, discountName: discount?.name, orderType: order.orderType,
          tableNo: order.tableId ? order.label : undefined, memberRef: memberForSale, payments,
          lezeki: linked && memberForSale ? { member: memberForSale, name: member?.name } : undefined, pax: order.pax, openOrderId: autosave ? order.id : undefined,
        })
        sale = r.sale
        return r.db
      })
      onPaid(sale!)
      if (linked) void runLezeki(merchant.id)
      return null
    } catch (e) {
      if (e instanceof SaleError) return e.message
      throw e
    }
  }

  return (
    <div className="sell">
      <section className="catalog">
        <div className="search-row">
          {onBack && <button className="secondary" onClick={onBack}>← Tables</button>}
          <input ref={searchRef} className="search" placeholder="Search or scan" value={query}
            onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} />
        </div>
        <div className="cat-col">
          <div className="cats">
            {categories.map((c) => (
              <button key={c.id} className={cat === c.id && !query ? 'cat active' : 'cat'} style={{ borderLeftColor: c.color }} onClick={() => { setCat(c.id); setQuery('') }}>{c.name}</button>
            ))}
          </div>
          <div className="grid-wrap">
            {notice && <div className="notice">{notice}</div>}
            <div className="grid">
              {shown.map((p) => {
                const low = merchant.features.stock && p.trackStock && p.stock <= p.lowStockAt
                return (
                  <button key={p.id} className="tile" onClick={() => tap(p)}>
                    <span className="tile-code" style={{ background: colorOf(p) }}>{shortCode(p.name)}</span>
                    <span className="tile-name">{p.name}</span>
                    <span className="tile-price">{fmt(p.price)}</span>
                    {merchant.features.stock && p.trackStock && <span className={low ? 'tile-stock low' : 'tile-stock'}>{p.stock} left</span>}
                  </button>
                )
              })}
              {!shown.length && <p className="muted">No products match.</p>}
            </div>
          </div>
        </div>
        <button className="cart-bar" onClick={() => setCartOpen(true)}>
          <span className="cb-left"><strong>{order.tableId ? `Table ${order.label}` : order.label}</strong>
            <span>{itemCount ? `${itemCount} item${itemCount > 1 ? 's' : ''}` : 'No items yet'}</span></span>
          <span className="cb-total">{fmt(totals.total)}</span>
          <span className="cb-go">View order ▲</span>
        </button>
      </section>

      <aside className={cartOpen ? 'cart open' : 'cart'}>
        <div className="order-head">
          <button className="secondary sheet-back" onClick={() => setCartOpen(false)}>▼ Menu</button>
          <strong>{order.tableId ? `Table ${order.label}` : order.label}</strong>
          {merchant.features.tables && (
            <div className="pax" title="Number of diners">
              <span className="muted small">Pax</span>
              <button onClick={() => setOrder({ ...order, pax: Math.max(0, (order.pax ?? 0) - 1) })}>−</button>
              <span>{order.pax ?? 0}</span>
              <button onClick={() => setOrder({ ...order, pax: (order.pax ?? 0) + 1 })}>+</button>
            </div>
          )}
          {merchant.features.tables && (
            <div className="segs tight">
              {(['dine_in', 'takeaway'] as OrderType[]).map((t) => (
                <button key={t} className={order.orderType === t ? 'seg active' : 'seg'} onClick={() => setOrder({ ...order, orderType: t })}>{t === 'dine_in' ? 'Dine-in' : 'Takeaway'}</button>
              ))}
            </div>
          )}
        </div>
        <div className="lines">
          {!lines.length && <p className="muted empty">Tap an item to add it.</p>}
          {lines.map((l, i) => (
            <div key={i} className="line">
              <button className="line-main" onClick={() => setEditing(i)}>
                <span>
                  {l.name}
                  {l.modifiers?.map((m, k) => <small key={k} className="mod">+ {m.name}{m.price ? ` ${fmt(m.price)}` : ''}</small>)}
                  {l.note && <small className="mod note">* {l.note}</small>}
                </span>
                <span>{fmt(lineTotal(l))}{l.discount > 0 && <small className="muted"> (-{fmt(l.discount)})</small>}</span>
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
          {member ? (
            <div className="member-found">
              <span><strong>{member.name}</strong> <span className="muted small">Lezeki · {member.coins.toLocaleString()} coins ({fmt(member.coins)})</span></span>
              <button className="link" onClick={() => { setMember(null); setMemberMsg('') }}>Remove</button>
            </div>
          ) : (
            <div className="member-find">
              <input placeholder="Lezeki member: scan code or type phone" value={memberRef}
                onChange={(e) => { setMemberRef(e.target.value); setMemberMsg('') }}
                onKeyDown={(e) => e.key === 'Enter' && findMember(memberRef)} />
              <button className="secondary" onClick={() => setScanning(true)}>Scan</button>
              {memberRef.trim() && <button className="secondary" disabled={finding} onClick={() => findMember(memberRef)}>{finding ? '…' : 'Find'}</button>}
            </div>
          )}
          {memberMsg && <div className="muted small">{memberMsg}</div>}
          {linked && <button className="link small" onClick={() => setVoucherOpen(true)}>Use a Lezeki voucher</button>}
        </div>
        <div className="sums">
          <div className="r-row"><span>Subtotal</span><span>{fmt(totals.subtotal)}</span></div>
          {totals.billDiscount > 0 && <div className="r-row"><span>{discount?.name ?? 'Discount'}</span><span>-{fmt(totals.billDiscount)}</span></div>}
          {totals.serviceCharge > 0 && <div className="r-row"><span>Service charge</span><span>{fmt(totals.serviceCharge)}</span></div>}
          {totals.tax > 0 && <div className="r-row"><span>{merchant.taxInclusive ? 'Incl. SST' : 'SST'} {merchant.taxRate}%</span><span>{fmt(totals.tax)}</span></div>}
          <div className="r-row total"><span>Total</span><span>{fmt(totals.total)}</span></div>
        </div>
        <div className="cart-actions">
          {autosave && order.tableId && can(merchant, user, 'transfer_tables') && <button className="secondary" disabled={!lines.length} onClick={() => setDialog('move')}>Move table</button>}
          {can(merchant, user, 'give_discounts') && <button className="secondary" disabled={!lines.length} onClick={() => setDialog('discount')}>Discount</button>}
          {can(merchant, user, 'open_items') && <button className="secondary" onClick={() => setDialog('open')}>Open item</button>}
          {!autosave && <button className="secondary" disabled={!lines.length} onClick={() => { setLines(() => []); setDiscount(null) }}>Clear</button>}
          {autosave && <button className="secondary" onClick={onBack}>Save & close</button>}
          <button className="primary big" disabled={!lines.length} onClick={() => setDialog('pay')}>Pay {fmt(totals.total)}</button>
        </div>
      </aside>

      {picking && (
        <ModifierPicker product={picking.product} groups={groupsOf(picking.product)} remarks={merchant.presetRemarks}
          initial={picking.line !== undefined ? lines[picking.line] : undefined}
          onClose={() => setPicking(null)}
          onSave={(mods, note, qty) => {
            if (picking.line !== undefined) setLines((ls) => ls.map((l, j) => (j === picking.line ? { ...l, modifiers: mods.length ? mods : undefined, note, qty } : l)))
            else addLine(picking.product, mods, note, qty)
            setPicking(null)
          }} />
      )}
      {editing !== null && lines[editing] && (
        <LineEditor line={lines[editing]} remarks={merchant.presetRemarks}
          canChangeOptions={(() => { const p = products.find((x) => x.id === lines[editing].productId); return !!p && groupsOf(p).length > 0 })()}
          onOptions={() => { const p = products.find((x) => x.id === lines[editing].productId)!; setPicking({ product: p, line: editing }); setEditing(null) }}
          onClose={() => setEditing(null)}
          onSave={(l) => { setLines((ls) => ls.map((x, j) => (j === editing ? l : x))); setEditing(null) }}
          onRemove={() => { setLines((ls) => ls.filter((_, j) => j !== editing)); setEditing(null) }} />
      )}
      {dialog === 'discount' && (
        <DiscountDialog merchant={merchant} lines={lines} subtotal={totals.subtotal} onClose={() => setDialog(null)}
          onSave={(d) => { setDiscount(d); setDialog(null) }} />
      )}
      {dialog === 'move' && (
        <MoveTable merchant={merchant} order={order} onClose={() => setDialog(null)}
          onMove={(tableId, label) => { update((d) => moveOpenOrder(d, order.id, tableId, label)); setOrderState({ ...order, tableId, label }); setDialog(null) }} />
      )}
      {dialog === 'open' && (
        <OpenItemDialog onClose={() => setDialog(null)} onAdd={(name, price, qty) => {
          setLines((ls) => [...ls, { productId: `open:${uid()}`, name, categoryId: null, qty, unitPrice: price, discount: 0, note: 'Open item' }])
          setDialog(null)
        }} />
      )}
      {dialog === 'pay' && <PaymentDialog merchant={merchant} lines={lines} billDiscount={billDiscount} onClose={() => setDialog(null)} onPay={pay}
        coins={member && linked ? { member, staff: user.name } : null} />}
      {voucherOpen && <LezekiVoucher merchantId={merchant.id} staff={user.name} onClose={() => setVoucherOpen(false)} />}
      {scanning && <QrScanner title="Scan Lezeki code" onClose={() => setScanning(false)} onResult={(t) => { setScanning(false); void findMember(t) }} />}
    </div>
  )
}

function ModifierPicker({ product, groups, remarks, initial, onSave, onClose }: {
  product: Product; groups: ModifierGroup[]; remarks: string[]; initial?: SaleLine
  onSave: (m: ChosenModifier[], note: string | undefined, qty: number) => void; onClose: () => void
}) {
  const [chosen, setChosen] = useState<ChosenModifier[]>(initial?.modifiers ?? [])
  const [note, setNote] = useState(initial?.note ?? '')
  const [qty, setQty] = useState(initial?.qty ?? 1)
  const toggle = (g: ModifierGroup, name: string, price: number) => {
    const has = chosen.some((c) => c.group === g.name && c.name === name)
    if (has) return setChosen(chosen.filter((c) => !(c.group === g.name && c.name === name)))
    let next = [...chosen, { group: g.name, name, price }]
    const inGroup = next.filter((c) => c.group === g.name)
    // A pick-one group swaps the old choice for the new one.
    if (g.max > 0 && inGroup.length > g.max) next = next.filter((c) => c !== inGroup[0])
    setChosen(next)
  }
  const missing = groups.filter((g) => chosen.filter((c) => c.group === g.name).length < g.min)
  const extra = chosen.reduce((s, c) => s + c.price, 0)
  return (
    <Modal title={product.name} onClose={onClose} wide>
      {groups.map((g) => (
        <div key={g.id} className="mod-group">
          <div className="mod-title">{g.name}<span className="muted small">{g.min > 0 ? ` · pick ${g.min}` : ''}{g.max === 1 ? ' · one only' : ''}</span></div>
          <div className="mod-opts">
            {g.options.map((o) => {
              const on = chosen.some((c) => c.group === g.name && c.name === o.name)
              return <button key={o.id} className={on ? 'opt on' : 'opt'} onClick={() => toggle(g, o.name, o.price)}>{o.name}{o.price ? <small> +{fmt(o.price)}</small> : null}</button>
            })}
          </div>
        </div>
      ))}
      {remarks.length > 0 && (
        <div className="mod-group">
          <div className="mod-title">Remarks</div>
          <div className="mod-opts">
            {remarks.map((r) => <button key={r} className={note === r ? 'opt on' : 'opt'} onClick={() => setNote(note === r ? '' : r)}>{r}</button>)}
          </div>
        </div>
      )}
      <label>Other remark<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      <div className="modal-actions spread">
        <div className="qty">
          <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button onClick={() => setQty(qty + 1)}>+</button>
        </div>
        <button className="primary big" disabled={missing.length > 0} onClick={() => onSave(chosen, note.trim() || undefined, qty)}>
          {missing.length ? `Choose ${missing[0].name}` : `${initial ? 'Update' : 'Add'} ${fmt((product.price + extra) * qty)}`}
        </button>
      </div>
    </Modal>
  )
}

function LineEditor({ line, remarks, canChangeOptions, onOptions, onSave, onRemove, onClose }: {
  line: SaleLine; remarks: string[]; canChangeOptions: boolean; onOptions: () => void
  onSave: (l: SaleLine) => void; onRemove: () => void; onClose: () => void
}) {
  const [qty, setQty] = useState(String(line.qty))
  const [disc, setDisc] = useState(line.discount ? (line.discount / 100).toFixed(2) : '')
  const [note, setNote] = useState(line.note ?? '')
  const q = parseInt(qty, 10)
  const d = disc ? parseRM(disc) : 0
  const valid = q > 0 && d !== null && d <= q * unitWithMods(line)
  return (
    <Modal title={line.name} onClose={onClose}>
      {line.modifiers?.length ? <p className="muted">{line.modifiers.map((m) => m.name).join(', ')}</p> : null}
      {canChangeOptions && <button className="secondary wide" onClick={onOptions}>Change options</button>}
      <label>Quantity<input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      <label>Discount on this item (RM)<input inputMode="decimal" value={disc} placeholder="0.00" onChange={(e) => setDisc(e.target.value)} /></label>
      {remarks.length > 0 && <div className="mod-opts">{remarks.map((r) => <button key={r} className={note === r ? 'opt on' : 'opt'} onClick={() => setNote(note === r ? '' : r)}>{r}</button>)}</div>}
      <label>Remark<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      {!valid && <div className="error">Check the quantity and discount.</div>}
      <div className="modal-actions">
        <button className="danger" onClick={onRemove}>Remove item</button>
        <button className="primary" disabled={!valid} onClick={() => onSave({ ...line, qty: q, discount: d ?? 0, note: note.trim() || undefined })}>Save</button>
      </div>
    </Modal>
  )
}

function DiscountDialog({ merchant, lines, subtotal, onSave, onClose }: {
  merchant: Merchant; lines: SaleLine[]; subtotal: number
  onSave: (d: { amount: number; name?: string; preset?: PresetDiscount } | null) => void; onClose: () => void
}) {
  const [mode, setMode] = useState<'rm' | 'pct'>('pct')
  const [val, setVal] = useState('')
  const amount = mode === 'rm' ? parseRM(val || '0') : (() => { const p = parseFloat(val || '0'); return p >= 0 && p <= 100 ? Math.round((subtotal * p) / 100) : null })()
  const presets = discountsOn(merchant, localDate(new Date().toISOString()))
  return (
    <Modal title="Discount" onClose={onClose}>
      {presets.length > 0 && (
        <div className="quick">
          {presets.map((d) => (
            <button key={d.id} className="secondary" onClick={() => onSave({ amount: 0, name: d.name, preset: d })}>
              {d.name}<br /><small className="muted">-{fmt(presetDiscountAmount(lines, d))}</small>
            </button>
          ))}
        </div>
      )}
      <h3>Open discount</h3>
      <div className="segs">
        <button className={mode === 'pct' ? 'seg active' : 'seg'} onClick={() => setMode('pct')}>Percent (%)</button>
        <button className={mode === 'rm' ? 'seg active' : 'seg'} onClick={() => setMode('rm')}>Amount (RM)</button>
      </div>
      <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder={mode === 'rm' ? '0.00' : '10'} />
      {amount !== null && val && <p className="muted">Takes {fmt(Math.min(amount, subtotal))} off.</p>}
      <div className="modal-actions">
        <button className="secondary" onClick={() => onSave(null)}>Remove discount</button>
        <button className="primary" disabled={amount === null || !val} onClick={() => onSave({ amount: amount ?? 0, name: mode === 'pct' ? `Discount ${val}%` : 'Discount' })}>Apply</button>
      </div>
    </Modal>
  )
}

function MoveTable({ merchant, order, onMove, onClose }: { merchant: Merchant; order: OpenOrder; onMove: (id: string, label: string) => void; onClose: () => void }) {
  const db = useDb()
  const busy = new Set(db.openOrders.map((o) => o.tableId))
  const free = db.tables.filter((t) => t.merchantId === merchant.id && !busy.has(t.id))
  return (
    <Modal title={`Move table ${order.label} to`} onClose={onClose} wide>
      <div className="tables small-tables">
        {free.map((t) => <button key={t.id} className="table-btn" onClick={() => onMove(t.id, t.name)}><span className="t-name">{t.name}</span></button>)}
      </div>
    </Modal>
  )
}

/** Pseudo payment type for Lezeki coins; only offered when a member was found and the outlet is online. */
const COINS_TYPE: PaymentType = { id: 'lezeki-coins', name: 'Lezeki coins', kind: 'other', rounding: false, active: true }

function PaymentDialog({ merchant, lines, billDiscount, onPay, onClose, coins }: {
  merchant: Merchant; lines: SaleLine[]; billDiscount: number; onPay: (p: Payment[]) => string | null; onClose: () => void
  coins: { member: Member; staff: string } | null
}) {
  const types = merchant.paymentTypes.filter((t) => t.active)
  const [payments, setPayments] = useState<Payment[]>([])
  const [type, setType] = useState<PaymentType>(types[0])
  const [checkout] = useState(() => uid())
  const [asking, setAsking] = useState<{ holdId: string; coins: number } | null>(null)
  const spentCoins = payments.filter((p) => p.typeId === COINS_TYPE.id).reduce((s, p) => s + p.amount, 0)
  const [amount, setAmount] = useState('')
  const [ref, setRef] = useState('')
  const [error, setError] = useState('')
  const total = computeTotals(lines, billDiscount, merchant, roundingApplies([...payments, type])).total
  const paid = payments.reduce((s, p) => s + p.amount, 0)
  const due = Math.max(total - paid, 0)
  const isCash = type.kind === 'cash'
  const quick = isCash ? [...new Set([due, ...[1000, 2000, 5000, 10000].filter((n) => n > due)])].slice(0, 4)
    : type.id === COINS_TYPE.id ? [Math.min(due, coins ? Math.max(coins.member.coins - spentCoins, 0) : 0)].filter((n) => n > 0) : [due]

  const record = (p: Payment) => {
    const next = [...payments, p]
    setAmount(''); setRef('')
    if (next.reduce((s, x) => s + x.amount, 0) >= total) {
      const err = onPay(next)
      if (err) setError(err)
    } else setPayments(next)
  }

  // Lezeki coins: the customer approves on their phone; the till waits and checks every 2 seconds.
  const isCoins = type.id === COINS_TYPE.id
  const coinsLeft = coins ? Math.max(coins.member.coins - spentCoins, 0) : 0
  const askCoins = async (amt: number | null) => {
    setError('')
    if (!coins) return
    if (!amt || amt <= 0) return setError('Enter an amount.')
    if (amt > due) return setError('Coins cannot be more than the amount due.')
    if (amt > coinsLeft) return setError(`The customer has ${coinsLeft.toLocaleString()} coins (${fmt(coinsLeft)}).`)
    try {
      const r = await callLezeki('coins-request', { posMerchantId: merchant.id, staff: coins.staff, requestId: `${checkout}-${payments.length}`, member: coins.member.phone, coins: String(amt) })
      setAsking({ holdId: String(r.holdId), coins: amt })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  useEffect(() => {
    if (!asking) return
    let stop = false
    const timer = setInterval(async () => {
      try {
        const r = await callLezeki('coins-status', { posMerchantId: merchant.id, holdId: asking.holdId })
        if (stop) return
        if (r.status === 'captured') { setAsking(null); record(coinsPayment(asking.coins, asking.holdId)) }
        else if (r.status !== 'pending') { setAsking(null); setError(`The customer did not approve (${String(r.word)}). Take another payment.`) }
      } catch { /* keep waiting; the connection may be back on the next check */ }
    }, 2000)
    return () => { stop = true; clearInterval(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking])
  const cancelAsk = async () => {
    if (!asking) return
    const holdId = asking.holdId
    setAsking(null)
    try { await callLezeki('coins-cancel', { posMerchantId: merchant.id, holdId }) } catch { /* it expires by itself after 5 minutes */ }
  }
  const close = () => { void cancelAsk(); onClose() }

  const addPayment = (amt: number | null) => {
    if (isCoins) return void askCoins(amt)
    setError('')
    if (!amt || amt <= 0) return setError('Enter an amount.')
    if (!isCash && amt > due) return setError('Only cash can be more than the amount due.')
    const next = [...payments, { typeId: type.id, name: type.name, kind: type.kind, rounding: type.rounding, amount: amt, reference: ref.trim() || undefined }]
    setAmount(''); setRef('')
    if (next.reduce((s, p) => s + p.amount, 0) >= total) {
      const err = onPay(next)
      if (err) setError(err)
    } else setPayments(next)
  }

  return (
    <Modal title={`Pay ${fmt(total)}`} onClose={close}>
      <div className="pay-types">
        {types.map((t) => <button key={t.id} className={type.id === t.id ? 'seg active' : 'seg'} disabled={!!asking} onClick={() => setType(t)}>{t.name}</button>)}
        {coins && <button className={isCoins ? 'seg active' : 'seg'} disabled={!!asking} onClick={() => setType(COINS_TYPE)}>Lezeki coins</button>}
      </div>
      {isCoins && coins && (
        <p className="muted small">{coins.member.name} has {coinsLeft.toLocaleString()} coins ({fmt(coinsLeft)}). 100 coins = RM1. The customer approves on their phone in the Lezeki app.</p>
      )}
      {asking && (
        <div className="notice">
          Waiting for {coins?.member.name} to approve {asking.coins.toLocaleString()} coins ({fmt(asking.coins)}) on their phone…
          <div className="modal-actions"><button className="secondary" onClick={cancelAsk}>Cancel request</button></div>
        </div>
      )}
      {payments.length > 0 && (
        <div className="paid-list">
          {payments.map((p, i) => <div key={i} className="r-row"><span>{p.name}</span><span>{fmt(p.amount)}</span></div>)}
          <div className="r-row bold"><span>Still due</span><span>{fmt(due)}</span></div>
        </div>
      )}
      <div className="quick">
        {quick.map((q) => <button key={q} className="secondary" disabled={!!asking} onClick={() => addPayment(q)}>{q === due ? `Exact ${fmt(q)}` : fmt(q)}</button>)}
      </div>
      <label>Other amount (RM)
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addPayment(parseRM(amount))} />
      </label>
      {!isCash && !isCoins && <label>Reference (approval code, optional)<input value={ref} onChange={(e) => setRef(e.target.value)} /></label>}
      <p className="muted small">{isCoins ? 'Coins are taken only after the customer approves.' : type.rounding ? 'This payment type rounds the bill to the nearest 5 sen.' : 'Take the payment on the terminal first, then record it here.'} To split a bill, enter part of the amount, then pick the next payment type.</p>
      {error && <div className="error">{error}</div>}
      <div className="modal-actions">
        {payments.length > 0 && <button className="secondary" onClick={() => setPayments([])}>Start over</button>}
        <button className="primary" disabled={parseRM(amount) === null || !!asking} onClick={() => addPayment(parseRM(amount))}>{isCoins ? 'Ask customer to approve' : 'Add payment'}</button>
      </div>
    </Modal>
  )
}

function OpenItemDialog({ onAdd, onClose }: { onAdd: (name: string, price: number, qty: number) => void; onClose: () => void }) {
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState(1)
  const p = parseRM(price)
  return (
    <Modal title="Open item" onClose={onClose}>
      <p className="muted small">For something not on the menu. It shows on the receipt and reports as typed.</p>
      <label>Item name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Special order" /></label>
      <label>Price each (RM)<input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
      <div className="modal-actions spread">
        <div className="qty"><button onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span>{qty}</span><button onClick={() => setQty(qty + 1)}>+</button></div>
        <button className="primary" disabled={!name.trim() || !p} onClick={() => onAdd(name.trim(), p!, qty)}>Add {p ? fmt(p * qty) : ''}</button>
      </div>
    </Modal>
  )
}

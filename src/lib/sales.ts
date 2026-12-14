import type { Db, Merchant, OpenOrder, OrderType, Payment, Sale, SaleLine, Staff, Till } from './types'
import { computeTotals, lineTotal } from './cart'
import { uid } from './id'
import { can } from './roles'

export class SaleError extends Error {}

/** Rounding applies when every payment on the bill is a rounding type (normally cash only). */
export const roundingApplies = (payments: Pick<Payment, 'rounding'>[]) => payments.length > 0 && payments.every((p) => p.rounding)

export const openTillFor = (db: Db, merchantId: string) => db.tills.find((t) => t.merchantId === merchantId && !t.closedAt)

export interface NewSale {
  merchant: Merchant
  cashier: Staff
  lines: SaleLine[]
  billDiscount: number
  discountName?: string
  orderType: OrderType
  tableNo?: string
  memberRef?: string
  /** Set when the customer is a Lezeki member and the outlet is online. */
  lezeki?: Sale['lezeki']
  payments: Payment[]
  /** The open table order this sale settles, which is then closed. */
  openOrderId?: string
  pax?: number
  now?: Date
}

/** Records a completed sale: checks payment covers the bill, deducts stock, assigns the receipt number. */
export function completeSale(db: Db, input: NewSale): { db: Db; sale: Sale } {
  const { merchant: m, lines } = input
  if (!lines.length) throw new SaleError('The bill is empty.')
  const t = computeTotals(lines, input.billDiscount, m, roundingApplies(input.payments))
  const paid = input.payments.reduce((s, p) => s + p.amount, 0)
  if (paid < t.total) throw new SaleError('Payment is less than the total.')
  const nonCash = input.payments.filter((p) => p.kind !== 'cash').reduce((s, p) => s + p.amount, 0)
  if (nonCash > t.total) throw new SaleError('Only cash can be more than the total (for change).')

  const seq = (db.counters[m.id] ?? 0) + 1
  const now = input.now ?? new Date()
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '')
  const sale: Sale = {
    id: uid(),
    merchantId: m.id,
    number: `${ymd}-${String(seq).padStart(4, '0')}`,
    createdAt: now.toISOString(),
    cashierId: input.cashier.id,
    cashierName: input.cashier.name,
    orderType: input.orderType,
    tableNo: input.tableNo || undefined,
    memberRef: input.memberRef || undefined,
    lezeki: input.lezeki,
    discountName: input.discountName,
    pax: input.pax || undefined,
    kind: 'sale',
    tillId: openTillFor(db, m.id)?.id,
    lines,
    ...t,
    payments: input.payments,
    change: paid - t.total,
    status: 'completed',
    synced: false,
  }
  const next = applyStock(db, lines, -1)
  return {
    db: {
      ...next,
      sales: [sale, ...db.sales],
      counters: { ...db.counters, [m.id]: seq },
      openOrders: input.openOrderId ? db.openOrders.filter((o) => o.id !== input.openOrderId) : db.openOrders,
      cloud: input.openOrderId && db.cloud.links[m.id]
        ? { ...db.cloud, closedOrders: [...db.cloud.closedOrders, { id: input.openOrderId, merchantId: m.id }] } : db.cloud,
    },
    sale,
  }
}

/** Voids a sale (owner or manager only) and puts the stock back. */
export function voidSale(db: Db, saleId: string, by: Staff, reason: string): Db {
  const sale = db.sales.find((s) => s.id === saleId)
  if (!sale || sale.status === 'voided') throw new SaleError('Sale not found or already voided.')
  const m = db.merchants.find((x) => x.id === sale.merchantId)!
  if (!can(m, by, 'void_sales')) throw new SaleError('You do not have permission to void sales.')
  if (sale.kind === 'refund' || sale.refundedBy) throw new SaleError('A refunded sale cannot be voided.')
  const voided: Sale = { ...sale, status: 'voided', voidedBy: by.name, voidReason: reason, synced: false }
  return { ...applyStock(db, sale.lines, +1), sales: db.sales.map((s) => (s.id === saleId ? voided : s)) }
}

/**
 * Gives money back for an earlier sale (whole bill). Unlike a void, the original stays in its day's
 * takings and the refund is a new negative record on today's report and till.
 */
export function refundSale(db: Db, saleId: string, by: Staff, reason: string, via: Payment, now = new Date()): { db: Db; refund: Sale } {
  const sale = db.sales.find((s) => s.id === saleId)
  if (!sale || sale.status !== 'completed' || sale.kind === 'refund') throw new SaleError('Only a completed sale can be refunded.')
  if (sale.refundedBy) throw new SaleError('This sale was already refunded.')
  const m = db.merchants.find((x) => x.id === sale.merchantId)!
  if (!can(m, by, 'issue_refunds')) throw new SaleError('You do not have permission to issue refunds.')
  const seq = (db.counters[m.id] ?? 0) + 1
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '')
  const neg = (n: number) => (n ? -n : 0)
  const refund: Sale = {
    ...sale,
    id: uid(), number: `${ymd}-${String(seq).padStart(4, '0')}`, createdAt: now.toISOString(),
    cashierId: by.id, cashierName: by.name, kind: 'refund', refundOf: sale.id, refundReason: reason,
    lines: sale.lines.map((l) => ({ ...l, qty: -l.qty, discount: neg(l.discount) })),
    billDiscount: neg(sale.billDiscount), subtotal: neg(sale.subtotal), serviceCharge: neg(sale.serviceCharge),
    tax: neg(sale.tax), rounding: neg(sale.rounding), total: neg(sale.total),
    payments: [{ ...via, amount: -sale.total }], change: 0, tillId: openTillFor(db, m.id)?.id, synced: false,
  }
  const next = applyStock(db, sale.lines, +1)
  return {
    db: { ...next, sales: [refund, ...db.sales.map((s) => (s.id === saleId ? { ...s, refundedBy: refund.id, synced: false } : s))], counters: { ...db.counters, [m.id]: seq } },
    refund,
  }
}

function applyStock(db: Db, lines: SaleLine[], sign: 1 | -1): Db {
  const qty = new Map<string, number>()
  lines.forEach((l) => qty.set(l.productId, (qty.get(l.productId) ?? 0) + l.qty))
  return {
    ...db,
    products: db.products.map((p) =>
      p.trackStock && qty.has(p.id) ? { ...p, stock: p.stock + sign * qty.get(p.id)! } : p),
  }
}

// ---- Open orders (tables and held bills) ----

/** Saves an open order. An order with no lines is removed. */
export function saveOpenOrder(db: Db, order: OpenOrder): Db {
  const rest = db.openOrders.filter((o) => o.id !== order.id)
  const linked = !!db.cloud.links[order.merchantId]
  const existed = rest.length !== db.openOrders.length
  if (!order.lines.length) {
    return { ...db, openOrders: rest, cloud: linked && existed ? { ...db.cloud, closedOrders: [...db.cloud.closedOrders, { id: order.id, merchantId: order.merchantId }] } : db.cloud }
  }
  return { ...db, openOrders: [...rest, { ...order, dirty: true }] }
}

/** Moves an open order to another table, if that table is free. */
export function moveOpenOrder(db: Db, orderId: string, tableId: string, label: string): Db {
  if (db.openOrders.some((o) => o.tableId === tableId)) throw new SaleError('That table already has an order.')
  return { ...db, openOrders: db.openOrders.map((o) => (o.id === orderId ? { ...o, tableId, label, dirty: true } : o)) }
}

// ---- Till (cash drawer) ----

export function openTill(db: Db, merchantId: string, by: Staff, float: number, now = new Date()): Db {
  if (openTillFor(db, merchantId)) throw new SaleError('A till is already open.')
  const till: Till = { id: uid(), merchantId, openedAt: now.toISOString(), openedBy: by.name, openingFloat: float, payInOut: [] }
  return { ...db, tills: [...db.tills, till] }
}

export function addPayInOut(db: Db, tillId: string, type: 'in' | 'out', amount: number, reason: string, by: Staff, now = new Date()): Db {
  if (amount <= 0) throw new SaleError('Enter an amount.')
  return {
    ...db,
    tills: db.tills.map((t) => (t.id === tillId && !t.closedAt
      ? { ...t, synced: false, payInOut: [...t.payInOut, { type, amount, reason, at: now.toISOString(), by: by.name }] } : t)),
  }
}

export interface TillSummary {
  float: number
  cashSales: number
  payIn: number
  payOut: number
  expectedCash: number
  byMethod: Record<string, number>
  count: number
  net: number
}

export function tillSummary(db: Db, till: Till): TillSummary {
  const sales = db.sales.filter((s) => s.tillId === till.id && s.status === 'completed')
  const byMethod = paymentsByMethod(sales)
  const cashSales = sales.reduce((a, s) => a + s.payments.filter((p) => p.kind === 'cash').reduce((b, p) => b + p.amount, 0) - s.change, 0)
  const payIn = till.payInOut.filter((p) => p.type === 'in').reduce((a, p) => a + p.amount, 0)
  const payOut = till.payInOut.filter((p) => p.type === 'out').reduce((a, p) => a + p.amount, 0)
  return {
    float: till.openingFloat, cashSales, payIn, payOut,
    expectedCash: till.openingFloat + cashSales + payIn - payOut,
    byMethod, count: sales.filter((s) => s.kind !== 'refund').length, net: sales.reduce((a, s) => a + s.total, 0),
  }
}

export function closeTill(db: Db, tillId: string, counted: number, by: Staff, now = new Date()): Db {
  const till = db.tills.find((t) => t.id === tillId)
  if (!till || till.closedAt) throw new SaleError('Till not found or already closed.')
  const expectedCash = tillSummary(db, till).expectedCash
  return {
    ...db,
    tills: db.tills.map((t) => (t.id === tillId ? { ...t, synced: false, closedAt: now.toISOString(), closedBy: by.name, countedCash: counted, expectedCash } : t)),
  }
}

// ---- Reports ----

/** Takings per payment type name. Cash is net of change given. */
function paymentsByMethod(sales: Sale[]) {
  const byMethod: Record<string, number> = {}
  for (const s of sales) {
    let changeLeft = s.change
    for (const p of s.payments) {
      let amt = p.amount
      if (p.kind === 'cash' && changeLeft > 0) { const c = Math.min(changeLeft, amt); amt -= c; changeLeft -= c }
      byMethod[p.name] = (byMethod[p.name] ?? 0) + amt
    }
  }
  return byMethod
}

export interface DayReport {
  count: number
  voidCount: number
  gross: number
  discounts: number
  serviceCharge: number
  tax: number
  rounding: number
  net: number
  byMethod: Record<string, number>
  byCategory: { name: string; amount: number }[]
  topItems: { name: string; qty: number; amount: number }[]
  byHour: number[]
  refunds: number
  refundCount: number
  pax: number
  avgPerBill: number
  avgPerPax: number
}

/** End-of-day summary for one merchant and one local calendar date (YYYY-MM-DD). */
export function dayReport(db: Db, merchantId: string, date: string): DayReport {
  const all = db.sales.filter((s) => s.merchantId === merchantId && localDate(s.createdAt) === date)
  const sales = all.filter((s) => s.status === 'completed')
  const bills = sales.filter((s) => s.kind !== 'refund')
  const refundList = sales.filter((s) => s.kind === 'refund')
  const items = new Map<string, { name: string; qty: number; amount: number }>()
  const cats = new Map<string, number>()
  const byHour = Array(24).fill(0) as number[]
  for (const s of sales) {
    for (const l of s.lines) {
      const it = items.get(l.productId) ?? { name: l.name, qty: 0, amount: 0 }
      it.qty += l.qty; it.amount += lineTotal(l)
      items.set(l.productId, it)
      const cat = db.categories.find((c) => c.id === l.categoryId)?.name ?? 'Other'
      cats.set(cat, (cats.get(cat) ?? 0) + lineTotal(l))
    }
    byHour[new Date(s.createdAt).getHours()] += s.total
  }
  const sum = (f: (s: Sale) => number) => sales.reduce((a, s) => a + f(s), 0)
  const pax = bills.reduce((a, s) => a + (s.pax ?? 0), 0)
  const billTotal = bills.reduce((a, s) => a + s.total, 0)
  return {
    count: bills.length,
    voidCount: all.length - sales.length,
    refunds: refundList.reduce((a, s) => a + s.total, 0),
    refundCount: refundList.length,
    pax,
    avgPerBill: bills.length ? Math.round(billTotal / bills.length) : 0,
    avgPerPax: pax ? Math.round(billTotal / pax) : 0,
    gross: sum((s) => s.subtotal),
    discounts: sum((s) => s.billDiscount),
    serviceCharge: sum((s) => s.serviceCharge),
    tax: sum((s) => s.tax),
    rounding: sum((s) => s.rounding),
    net: sum((s) => s.total),
    byMethod: paymentsByMethod(sales),
    byCategory: [...cats.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    topItems: [...items.values()].sort((a, b) => b.amount - a.amount),
    byHour,
  }
}

export const localDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Net sales for the calendar month containing `date` (YYYY-MM-DD), for the sales target. */
export function monthToDate(db: Db, merchantId: string, date: string): number {
  const month = date.slice(0, 7)
  return db.sales.filter((s) => s.merchantId === merchantId && s.status === 'completed' && localDate(s.createdAt).startsWith(month) && localDate(s.createdAt) <= date)
    .reduce((a, s) => a + s.total, 0)
}

/** Discounts offered today: active and within their dates. */
export const discountsOn = (m: Merchant, date: string) =>
  m.discounts.filter((d) => d.active && (!d.from || d.from <= date) && (!d.to || d.to >= date))

const csvCell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n')

/** One row per sale line for a day, for spreadsheets or accounting. */
export function salesCsv(db: Db, merchantId: string, date: string): string {
  const rows: (string | number)[][] = [['Receipt', 'Time', 'Type', 'Status', 'Cashier', 'Table', 'Pax', 'Item', 'Options', 'Qty', 'Line total (RM)', 'Bill total (RM)', 'Paid by']]
  const sales = db.sales.filter((s) => s.merchantId === merchantId && localDate(s.createdAt) === date).slice().reverse()
  for (const s of sales) {
    s.lines.forEach((l, i) => rows.push([
      s.number, new Date(s.createdAt).toLocaleTimeString('en-MY'), s.kind === 'refund' ? 'Refund' : 'Sale', s.status, s.cashierName,
      s.tableNo ?? '', s.pax ?? '', l.name, (l.modifiers ?? []).map((m) => m.name).join(' / '), l.qty,
      (lineTotal(l) / 100).toFixed(2), i === 0 ? (s.total / 100).toFixed(2) : '', i === 0 ? s.payments.map((p) => p.name).join(' + ') : '',
    ]))
  }
  return toCsv(rows)
}

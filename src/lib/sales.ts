import type { Db, Merchant, OrderType, Payment, Sale, SaleLine, Staff } from './types'
import { computeTotals } from './cart'
import { uid } from './id'

export interface NewSale {
  merchant: Merchant
  cashier: Staff
  lines: SaleLine[]
  billDiscount: number
  orderType: OrderType
  tableNo?: string
  memberRef?: string
  payments: Payment[]
  now?: Date
}

export class SaleError extends Error {}

/** Records a completed sale: checks payment covers the bill, deducts stock, assigns the receipt number. */
export function completeSale(db: Db, input: NewSale): { db: Db; sale: Sale } {
  const { merchant: m, lines } = input
  if (!lines.length) throw new SaleError('The cart is empty.')
  const cashOnly = input.payments.length > 0 && input.payments.every((p) => p.method === 'cash')
  const t = computeTotals(lines, input.billDiscount, m, cashOnly)
  const paid = input.payments.reduce((s, p) => s + p.amount, 0)
  if (paid < t.total) throw new SaleError('Payment is less than the total.')
  const nonCash = input.payments.filter((p) => p.method !== 'cash').reduce((s, p) => s + p.amount, 0)
  if (nonCash > t.total) throw new SaleError('Card, QR or e-wallet payments cannot be more than the total.')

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
    lines,
    ...t,
    payments: input.payments,
    change: paid - t.total,
    status: 'completed',
    synced: false,
  }
  return { db: { ...applyStock(db, lines, -1), sales: [sale, ...db.sales], counters: { ...db.counters, [m.id]: seq } }, sale }
}

/** Voids a sale (owner or manager only) and puts the stock back. */
export function voidSale(db: Db, saleId: string, by: Staff, reason: string): Db {
  if (by.role === 'cashier') throw new SaleError('Only an owner or manager can void a sale.')
  const sale = db.sales.find((s) => s.id === saleId)
  if (!sale || sale.status === 'voided') throw new SaleError('Sale not found or already voided.')
  const voided: Sale = { ...sale, status: 'voided', voidedBy: by.name, voidReason: reason, synced: false }
  return { ...applyStock(db, sale.lines, +1), sales: db.sales.map((s) => (s.id === saleId ? voided : s)) }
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
  topItems: { name: string; qty: number; amount: number }[]
  byHour: number[]
}

/** End-of-day summary for one merchant and one local calendar date (YYYY-MM-DD). */
export function dayReport(db: Db, merchantId: string, date: string): DayReport {
  const all = db.sales.filter((s) => s.merchantId === merchantId && localDate(s.createdAt) === date)
  const sales = all.filter((s) => s.status === 'completed')
  const byMethod: Record<string, number> = {}
  const items = new Map<string, { name: string; qty: number; amount: number }>()
  const byHour = Array(24).fill(0) as number[]
  for (const s of sales) {
    // Cash taken = cash paid minus change given.
    for (const p of s.payments) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount - (p.method === 'cash' ? s.change : 0)
    for (const l of s.lines) {
      const it = items.get(l.productId) ?? { name: l.name, qty: 0, amount: 0 }
      it.qty += l.qty; it.amount += l.qty * l.unitPrice - l.discount
      items.set(l.productId, it)
    }
    byHour[new Date(s.createdAt).getHours()] += s.total
  }
  const sum = (f: (s: Sale) => number) => sales.reduce((a, s) => a + f(s), 0)
  return {
    count: sales.length,
    voidCount: all.length - sales.length,
    gross: sum((s) => s.subtotal),
    discounts: sum((s) => s.billDiscount),
    serviceCharge: sum((s) => s.serviceCharge),
    tax: sum((s) => s.tax),
    rounding: sum((s) => s.rounding),
    net: sum((s) => s.total),
    byMethod,
    topItems: [...items.values()].sort((a, b) => b.amount - a.amount),
    byHour,
  }
}

export const localDate = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

import type { Merchant, Money, PresetDiscount, SaleLine } from './types'
import { roundTo5 } from './money'

export interface Totals {
  subtotal: Money
  billDiscount: Money
  serviceCharge: Money
  tax: Money
  rounding: Money
  total: Money
}

/** Price of one unit including its modifiers. */
export const unitWithMods = (l: SaleLine) => l.unitPrice + (l.modifiers ?? []).reduce((s, m) => s + m.price, 0)

/** What the line costs after its own discount. */
export const lineTotal = (l: SaleLine) => l.qty * unitWithMods(l) - l.discount

/**
 * Works out the bill. Order: line totals -> bill discount -> service charge -> tax -> cash rounding.
 * With tax-inclusive prices the tax is the part of the price that is tax (shown for the receipt, not added).
 */
export function computeTotals(
  lines: SaleLine[],
  billDiscount: Money,
  m: Pick<Merchant, 'taxRate' | 'taxInclusive' | 'serviceCharge'>,
  cashRounding: boolean,
): Totals {
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0)
  const disc = Math.min(Math.max(billDiscount, 0), subtotal)
  const afterDisc = subtotal - disc
  const serviceCharge = Math.round((afterDisc * m.serviceCharge) / 100)
  const taxable = afterDisc + serviceCharge
  let tax: Money
  let beforeRounding: Money
  if (m.taxInclusive) {
    tax = Math.round(taxable - taxable / (1 + m.taxRate / 100))
    beforeRounding = taxable
  } else {
    tax = Math.round((taxable * m.taxRate) / 100)
    beforeRounding = taxable + tax
  }
  const total = cashRounding ? roundTo5(beforeRounding) : beforeRounding
  return { subtotal, billDiscount: disc, serviceCharge, tax, rounding: total - beforeRounding, total }
}

/** Amount a preset discount takes off these lines (only lines in its categories, if it has any). */
export function presetDiscountAmount(lines: SaleLine[], d: PresetDiscount): Money {
  const base = lines
    .filter((l) => !d.categoryIds.length || (l.categoryId && d.categoryIds.includes(l.categoryId)))
    .reduce((s, l) => s + lineTotal(l), 0)
  const raw = d.type === 'percent' ? Math.round((base * d.value) / 100) : Math.min(d.value, base)
  return d.cap > 0 ? Math.min(raw, d.cap) : raw
}

/** Two lines are the same order item when product, modifiers and note match. */
export const sameItem = (a: SaleLine, b: SaleLine) =>
  a.productId === b.productId && (a.note ?? '') === (b.note ?? '') && a.discount === 0 && b.discount === 0 &&
  JSON.stringify(a.modifiers ?? []) === JSON.stringify(b.modifiers ?? [])

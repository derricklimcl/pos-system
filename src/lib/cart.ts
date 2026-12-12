import type { Merchant, Money, PaymentMethod, SaleLine } from './types'
import { roundTo5 } from './money'

export interface Totals {
  subtotal: Money
  billDiscount: Money
  serviceCharge: Money
  tax: Money
  rounding: Money
  total: Money
}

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
  const subtotal = lines.reduce((s, l) => s + l.qty * l.unitPrice - l.discount, 0)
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

export const paymentLabel: Record<PaymentMethod, string> = {
  cash: 'Cash',
  qr: 'DuitNow QR',
  card: 'Card',
  ewallet: 'E-wallet',
}

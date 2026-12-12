import { describe, expect, it } from 'vitest'
import { seedDb } from './seed'
import { completeSale, dayReport, localDate, SaleError, voidSale } from './sales'
import { computeTotals } from './cart'
import { parseRM, fmt } from './money'

const setup = () => {
  const db = seedDb()
  const m = db.merchants[0]
  const cashier = db.staff.find((s) => s.merchantId === m.id && s.role === 'cashier')!
  const owner = db.staff.find((s) => s.merchantId === m.id && s.role === 'owner')!
  const coke = db.products.find((p) => p.name === 'Coke (can)')!
  return { db, m, cashier, owner, coke }
}

describe('money', () => {
  it('parses and formats', () => {
    expect(parseRM('12.5')).toBe(1250)
    expect(parseRM('RM 3')).toBe(300)
    expect(parseRM('1.234')).toBeNull()
    expect(fmt(123456)).toBe('RM 1,234.56')
  })
})

describe('totals', () => {
  const line = { productId: 'x', name: 'x', qty: 3, unitPrice: 333, discount: 0 }
  it('adds exclusive tax and rounds cash to 5 sen', () => {
    const t = computeTotals([line], 0, { taxRate: 6, taxInclusive: false, serviceCharge: 0 }, true)
    expect(t.subtotal).toBe(999)
    expect(t.tax).toBe(60)
    expect(t.total).toBe(1060)
    expect(t.rounding).toBe(1)
  })
  it('extracts inclusive tax without changing the total', () => {
    const t = computeTotals([{ ...line, qty: 1, unitPrice: 1060 }], 0, { taxRate: 6, taxInclusive: true, serviceCharge: 0 }, false)
    expect(t.total).toBe(1060)
    expect(t.tax).toBe(60)
  })
  it('applies service charge before tax and caps bill discount', () => {
    const t = computeTotals([{ ...line, qty: 1, unitPrice: 1000 }], 5000, { taxRate: 6, taxInclusive: false, serviceCharge: 10 }, false)
    expect(t.billDiscount).toBe(1000)
    expect(t.total).toBe(0)
  })
})

describe('sales', () => {
  it('completes a cash sale, deducts stock and numbers receipts', () => {
    const { db, m, cashier, coke } = setup()
    const lines = [{ productId: coke.id, name: coke.name, qty: 2, unitPrice: coke.price, discount: 0 }]
    const r = completeSale(db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'cash', amount: 1000 }], now: new Date('2026-12-12T04:00:00Z') })
    expect(r.sale.total).toBe(740) // 700 + 6% = 742 -> rounds to 740 for cash
    expect(r.sale.change).toBe(260)
    expect(r.sale.number).toBe('261212-0001')
    expect(r.db.products.find((p) => p.id === coke.id)!.stock).toBe(coke.stock - 2)
    const r2 = completeSale(r.db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'card', amount: 742 }], now: new Date('2026-12-12T05:00:00Z') })
    expect(r2.sale.number).toBe('261212-0002')
    expect(r2.sale.total).toBe(742) // no rounding for card
  })
  it('rejects underpayment and card overpayment', () => {
    const { db, m, cashier, coke } = setup()
    const lines = [{ productId: coke.id, name: coke.name, qty: 1, unitPrice: coke.price, discount: 0 }]
    expect(() => completeSale(db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'cash', amount: 100 }] })).toThrow(SaleError)
    expect(() => completeSale(db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'card', amount: 9999 }] })).toThrow(SaleError)
  })
  it('voids restore stock, need an owner, and drop out of the report', () => {
    const { db, m, cashier, owner, coke } = setup()
    const lines = [{ productId: coke.id, name: coke.name, qty: 3, unitPrice: coke.price, discount: 0 }]
    const { db: d1, sale } = completeSale(db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'qr', amount: 1113 }] })
    expect(() => voidSale(d1, sale.id, cashier, 'x')).toThrow(SaleError)
    const d2 = voidSale(d1, sale.id, owner, 'wrong item')
    expect(d2.products.find((p) => p.id === coke.id)!.stock).toBe(coke.stock)
    const rep = dayReport(d2, m.id, localDate(sale.createdAt))
    expect(rep.count).toBe(0)
    expect(rep.voidCount).toBe(1)
  })
  it('reports cash net of change', () => {
    const { db, m, cashier, coke } = setup()
    const lines = [{ productId: coke.id, name: coke.name, qty: 1, unitPrice: coke.price, discount: 0 }]
    const { db: d1, sale } = completeSale(db, { merchant: m, cashier, lines, billDiscount: 0, orderType: 'counter', payments: [{ method: 'cash', amount: 500 }] })
    const rep = dayReport(d1, m.id, localDate(sale.createdAt))
    expect(rep.byMethod.cash).toBe(sale.total)
    expect(rep.net).toBe(sale.total)
  })
})

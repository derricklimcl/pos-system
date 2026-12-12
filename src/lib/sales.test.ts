import { describe, expect, it } from 'vitest'
import { seedDb } from './seed'
import { addPayInOut, closeTill, completeSale, dayReport, localDate, moveOpenOrder, openTill, saveOpenOrder, SaleError, tillSummary, voidSale } from './sales'
import { computeTotals, lineTotal, presetDiscountAmount } from './cart'
import { parseRM, fmt } from './money'
import type { Payment, SaleLine } from './types'

const cash = (amount: number): Payment => ({ typeId: 'pt-cash', name: 'Cash', kind: 'cash', rounding: true, amount })
const visa = (amount: number): Payment => ({ typeId: 'pt-visa', name: 'Visa', kind: 'card', rounding: false, amount })

const setup = () => {
  const db = seedDb()
  const m = db.merchants.find((x) => x.id === 'm-jiak88-ss15')!
  const cashier = db.staff.find((s) => s.merchantId === m.id && s.role === 'cashier')!
  const owner = db.staff.find((s) => s.merchantId === m.id && s.role === 'owner')!
  const coke = db.products.find((p) => p.name === 'Coca Cola Tin')!
  const line = (qty: number): SaleLine => ({ productId: coke.id, name: coke.name, categoryId: coke.categoryId, qty, unitPrice: coke.price, discount: 0 })
  return { db, m, cashier, owner, coke, line }
}

describe('seed', () => {
  it('loads the Jiak88 SS15 menu with modifiers and tables', () => {
    const { db, m } = setup()
    expect(db.products.filter((p) => p.merchantId === m.id).length).toBeGreaterThan(200)
    expect(db.modifierGroups.find((g) => g.name === 'Coffee - Take Away')!.options.find((o) => o.name === 'Paper Cup')!.price).toBe(90)
    expect(db.tables.filter((t) => t.merchantId === m.id && t.section === 'Section One')).toHaveLength(60)
    const teh = db.products.find((p) => p.name === 'Teh (S)')!
    expect(teh.price).toBe(260)
    expect(teh.modifierGroupIds.length).toBe(3)
  })
})

describe('money', () => {
  it('parses and formats', () => {
    expect(parseRM('12.5')).toBe(1250)
    expect(parseRM('RM 3')).toBe(300)
    expect(parseRM('1.234')).toBeNull()
    expect(fmt(123456)).toBe('RM 1,234.56')
  })
})

describe('totals', () => {
  const line: SaleLine = { productId: 'x', name: 'x', qty: 3, unitPrice: 333, discount: 0 }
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
  it('caps bill discount at the subtotal', () => {
    const t = computeTotals([{ ...line, qty: 1, unitPrice: 1000 }], 5000, { taxRate: 6, taxInclusive: false, serviceCharge: 10 }, false)
    expect(t.billDiscount).toBe(1000)
    expect(t.total).toBe(0)
  })
  it('adds modifier prices per unit', () => {
    const l: SaleLine = { productId: 'x', name: 'Kopi', qty: 2, unitPrice: 260, discount: 0, modifiers: [{ group: 'TA', name: 'Paper Cup', price: 90 }, { group: 'B', name: 'Less Ice', price: 0 }] }
    expect(lineTotal(l)).toBe(700)
  })
  it('applies preset discounts to their categories with a cap', () => {
    const lines: SaleLine[] = [
      { productId: 'a', name: 'a', categoryId: 'drinks', qty: 10, unitPrice: 1000, discount: 0 },
      { productId: 'b', name: 'b', categoryId: 'food', qty: 1, unitPrice: 1000, discount: 0 },
    ]
    expect(presetDiscountAmount(lines, { id: 'd', name: 'd', type: 'percent', value: 10, cap: 500, categoryIds: ['drinks'], active: true })).toBe(500)
    expect(presetDiscountAmount(lines, { id: 'd', name: 'd', type: 'percent', value: 10, cap: 0, categoryIds: [], active: true })).toBe(1100)
    expect(presetDiscountAmount(lines, { id: 'd', name: 'd', type: 'amount', value: 300, cap: 0, categoryIds: ['food'], active: true })).toBe(300)
  })
})

describe('sales', () => {
  it('completes a cash sale, deducts stock and numbers receipts', () => {
    const { db, m, cashier, coke, line } = setup()
    const r = completeSale(db, { merchant: m, cashier, lines: [line(2)], billDiscount: 0, orderType: 'dine_in', payments: [cash(1000)], now: new Date('2026-12-12T04:00:00Z') })
    expect(r.sale.total).toBe(600)
    expect(r.sale.change).toBe(400)
    expect(r.sale.number).toBe('261212-0001')
    expect(r.db.products.find((p) => p.id === coke.id)!.stock).toBe(coke.stock - 2)
    const r2 = completeSale(r.db, { merchant: m, cashier, lines: [line(1)], billDiscount: 0, orderType: 'dine_in', payments: [visa(300)], now: new Date('2026-12-12T05:00:00Z') })
    expect(r2.sale.number).toBe('261212-0002')
  })
  it('rejects underpayment and card overpayment', () => {
    const { db, m, cashier, line } = setup()
    expect(() => completeSale(db, { merchant: m, cashier, lines: [line(1)], billDiscount: 0, orderType: 'counter', payments: [cash(100)] })).toThrow(SaleError)
    expect(() => completeSale(db, { merchant: m, cashier, lines: [line(1)], billDiscount: 0, orderType: 'counter', payments: [visa(9999)] })).toThrow(SaleError)
  })
  it('voids restore stock, need an owner, and drop out of the report', () => {
    const { db, m, cashier, owner, coke, line } = setup()
    const { db: d1, sale } = completeSale(db, { merchant: m, cashier, lines: [line(3)], billDiscount: 0, orderType: 'counter', payments: [visa(900)] })
    expect(() => voidSale(d1, sale.id, cashier, 'x')).toThrow(SaleError)
    const d2 = voidSale(d1, sale.id, owner, 'Wrong item keyed in')
    expect(d2.products.find((p) => p.id === coke.id)!.stock).toBe(coke.stock)
    const rep = dayReport(d2, m.id, localDate(sale.createdAt))
    expect(rep.count).toBe(0)
    expect(rep.voidCount).toBe(1)
  })
  it('reports takings per payment type, cash net of change, split bills', () => {
    const { db, m, cashier, line } = setup()
    const { db: d1, sale } = completeSale(db, { merchant: m, cashier, lines: [line(3)], billDiscount: 0, orderType: 'counter', payments: [visa(500), cash(1000)] })
    expect(sale.change).toBe(600)
    const rep = dayReport(d1, m.id, localDate(sale.createdAt))
    expect(rep.byMethod).toEqual({ Visa: 500, Cash: 400 })
    expect(rep.byCategory[0]).toEqual({ name: 'Softdrink', amount: 900 })
  })
})

describe('open orders', () => {
  it('keeps a table order until paid, and can move tables', () => {
    const { db, m, cashier, line } = setup()
    const order = { id: 'o1', merchantId: m.id, tableId: 't-5', label: '5', orderType: 'dine_in' as const, lines: [line(2)], openedAt: '', openedBy: 'x' }
    let d = saveOpenOrder(db, order)
    expect(d.openOrders).toHaveLength(1)
    d = moveOpenOrder(d, 'o1', 't-6', '6')
    expect(d.openOrders[0].tableId).toBe('t-6')
    expect(() => moveOpenOrder(saveOpenOrder(d, { ...order, id: 'o2', tableId: 't-7' }), 'o1', 't-7', '7')).toThrow(SaleError)
    d = completeSale(d, { merchant: m, cashier, lines: order.lines, billDiscount: 0, orderType: 'dine_in', tableNo: '6', payments: [cash(600)], openOrderId: 'o1' }).db
    expect(d.openOrders).toHaveLength(0)
    expect(saveOpenOrder(db, { ...order, lines: [] }).openOrders).toHaveLength(0)
  })
})

describe('till', () => {
  it('expects float + cash sales + pay in - pay out', () => {
    const { db, m, cashier, line } = setup()
    let d = openTill(db, m.id, cashier, 10000)
    expect(() => openTill(d, m.id, cashier, 0)).toThrow(SaleError)
    const till = d.tills[0]
    d = completeSale(d, { merchant: m, cashier, lines: [line(2)], billDiscount: 0, orderType: 'counter', payments: [cash(1000)] }).db
    d = completeSale(d, { merchant: m, cashier, lines: [line(1)], billDiscount: 0, orderType: 'counter', payments: [visa(300)] }).db
    d = addPayInOut(d, till.id, 'out', 2000, 'Ice supplier', cashier)
    d = addPayInOut(d, till.id, 'in', 500, 'Change top-up', cashier)
    const s = tillSummary(d, d.tills[0])
    expect(s.cashSales).toBe(600)
    expect(s.expectedCash).toBe(10000 + 600 + 500 - 2000)
    d = closeTill(d, till.id, 9000, cashier)
    expect(d.tills[0].countedCash).toBe(9000)
    expect(d.tills[0].expectedCash).toBe(9100)
  })
})

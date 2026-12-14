import { describe, expect, it } from 'vitest'
import { seedDb } from './seed'
import { completeSale, voidSale } from './sales'
import { coinsPayment, earningBill, lezekiToDo, LezekiError, sendToLezeki, type LezekiCall } from './lezeki'
import type { Db, Payment, SaleLine } from './types'

const cash = (amount: number): Payment => ({ typeId: 'pt-cash', name: 'Cash', kind: 'cash', rounding: true, amount })

const setup = () => {
  let db: Db = seedDb()
  const m = db.merchants.find((x) => x.id === 'm-jiak88-ss15')!
  db = { ...db, cloud: { ...db.cloud, links: { [m.id]: { brandId: 'b-jiak88', role: 'device' } } } }
  const owner = db.staff.find((s) => s.merchantId === m.id && s.role === 'owner')!
  const coke = db.products.find((p) => p.name === 'Coca Cola Tin')!
  const line = (qty: number): SaleLine => ({ productId: coke.id, name: coke.name, categoryId: coke.categoryId, qty, unitPrice: coke.price, discount: 0 })
  const sell = (d: Db, payments: Payment[], member = '60129990001') =>
    completeSale(d, { merchant: m, cashier: owner, lines: [line(10)], billDiscount: 0, orderType: 'counter', memberRef: member, payments, lezeki: { member, name: 'Mei' } })
  return { db, m, owner, coke, sell }
}

/** Records calls; answers like Lezeki would. */
const fakeLezeki = (fail?: (fn: string) => Error | null) => {
  const calls: { fn: string; body: Record<string, unknown> }[] = []
  const call: LezekiCall = async (fn, body) => {
    calls.push({ fn, body })
    const err = fail?.(fn)
    if (err) throw err
    if (fn === 'earn') return { coins: String(Math.floor(Number(body.billRinggit) * 5)), name: 'Mei' }
    return { ok: true }
  }
  return { calls, call }
}

describe('Lezeki coins at the till', () => {
  it('a member sale earns coins once, on the money part of the bill only', async () => {
    const { db, m, coke, sell } = setup()
    const total = 10 * coke.price
    const { db: d1, sale } = sell(db, [coinsPayment(300, 'hold-1'), cash(total - 300)])
    expect(earningBill(sale)).toBe(((total - 300) / 100).toFixed(2))
    const lz = fakeLezeki()
    const d2 = (await sendToLezeki(lz.call, d1, m.id))(d1)
    expect(lz.calls).toEqual([{ fn: 'earn', body: expect.objectContaining({ posMerchantId: m.id, saleId: sale.id, member: '60129990001', billRinggit: earningBill(sale) }) }])
    expect(d2.sales.find((s) => s.id === sale.id)!.lezeki).toMatchObject({ earned: String(Math.floor(Number(earningBill(sale)) * 5)), name: 'Mei' })
    // Nothing left to send, so a second run calls nothing.
    expect(lezekiToDo(d2, m.id)).toEqual({ earn: [], void: [] })
  })

  it('keeps coins waiting while offline and sends them when the connection is back', async () => {
    const { db, m, coke, sell } = setup()
    const { db: d1, sale } = sell(db, [cash(10 * coke.price)])
    const offline = fakeLezeki(() => new LezekiError('No connection to Lezeki.', false))
    const d2 = (await sendToLezeki(offline.call, d1, m.id))(d1)
    expect(d2.sales.find((s) => s.id === sale.id)!.lezeki!.earned).toBeUndefined()
    const online = fakeLezeki()
    const d3 = (await sendToLezeki(online.call, d2, m.id))(d2)
    expect(d3.sales.find((s) => s.id === sale.id)!.lezeki!.earned).toBeDefined()
  })

  it('stops trying when Lezeki says no (e.g. not a member), and shows why', async () => {
    const { db, m, coke, sell } = setup()
    const { db: d1, sale } = sell(db, [cash(10 * coke.price)], '60120000000')
    const lz = fakeLezeki(() => new LezekiError('Not a Lezeki member yet.', true))
    const d2 = (await sendToLezeki(lz.call, d1, m.id))(d1)
    expect(d2.sales.find((s) => s.id === sale.id)!.lezeki!.error).toMatch(/Not a Lezeki member/)
    expect(lezekiToDo(d2, m.id).earn).toEqual([])
  })

  it('a voided sale tells Lezeki to take back earned coins and return coins paid with', async () => {
    const { db, m, owner, coke, sell } = setup()
    const { db: d1, sale } = sell(db, [coinsPayment(500, 'hold-9'), cash(10 * coke.price - 500)])
    const d2 = (await sendToLezeki(fakeLezeki().call, d1, m.id))(d1)
    const d3 = voidSale(d2, sale.id, owner, 'Wrong item keyed in')
    const lz = fakeLezeki()
    const d4 = (await sendToLezeki(lz.call, d3, m.id))(d3)
    expect(lz.calls).toEqual([{ fn: 'void', body: expect.objectContaining({ saleId: sale.id, holdIds: ['hold-9'] }) }])
    expect(d4.sales.find((s) => s.id === sale.id)!.lezeki!.voided).toBe(true)
    expect(lezekiToDo(d4, m.id).void).toEqual([])
  })

  it('a sale with no member sends nothing', async () => {
    const { db, m, owner, coke } = setup()
    const { db: d1 } = completeSale(db, { merchant: m, cashier: owner, lines: [{ productId: coke.id, name: coke.name, qty: 1, unitPrice: coke.price, discount: 0 }], billDiscount: 0, orderType: 'counter', payments: [cash(coke.price)] })
    expect(lezekiToDo(d1, m.id)).toEqual({ earn: [], void: [] })
  })
})

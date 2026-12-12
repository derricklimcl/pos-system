import { describe, expect, it } from 'vitest'
import type { Remote } from './cloud'
import { downloadOutlet, hashPin, markCatalogDirty, syncOutlet, uploadBusiness } from './cloud'
import { seedDb } from './seed'
import { completeSale, saveOpenOrder } from './sales'
import type { Db, Payment } from './types'

type Row = Record<string, unknown>

/** In-memory stand-in for the cloud database. */
class FakeRemote implements Remote {
  tables = new Map<string, Map<string, Row>>()
  calls: string[] = []
  private t(name: string) { if (!this.tables.has(name)) this.tables.set(name, new Map()); return this.tables.get(name)! }
  async upsert(table: string, rows: Row[]) { this.calls.push(`upsert ${table} ${rows.length}`); rows.forEach((r) => this.t(table).set(r.id as string, { ...this.t(table).get(r.id as string), ...JSON.parse(JSON.stringify(r)) })) }
  async select(table: string, match: Row) {
    return [...this.t(table).values()].filter((r) => Object.entries(match).every(([k, v]) => r[k] === v)).map((r) => JSON.parse(JSON.stringify(r)))
  }
  async rpc(fn: string) { this.calls.push(`rpc ${fn}`) }
}

const cash = (amount: number): Payment => ({ typeId: 'pt-cash', name: 'Cash', kind: 'cash', rounding: true, amount })
const M = 'm-jiak88-ss15'
const apply = async (db: Db, p: Promise<(d: Db) => Db>) => (await p)(db)

describe('cloud sync', () => {
  it('links an outlet, shares table orders between tablets, uploads sales once', async () => {
    const remote = new FakeRemote()
    // Owner's device puts the outlet in the cloud.
    let a = seedDb()
    a = await apply(a, uploadBusiness(remote, a, M, 'b-jiak88', 'Jiak88'))
    expect(remote.calls[0]).toBe('rpc create_brand')
    expect(remote.tables.get('products')!.size).toBeGreaterThan(200)

    // A second tablet starts empty and downloads the outlet.
    let b: Db = { ...seedDb(), merchants: [], products: [], categories: [], staff: [], tables: [], modifierGroups: [] }
    b = await apply(b, downloadOutlet(remote, M, 'device'))
    expect(b.products.filter((p) => p.merchantId === M).length).toBe(a.products.filter((p) => p.merchantId === M).length)
    expect(b.merchants[0].name).toBe('Jiak88 SS15')
    const cashier = b.staff.find((s) => s.role === 'cashier')!
    expect(cashier.pin).toBe('')
    expect(cashier.pinHash).toBe(await hashPin(M, '2222'))

    // Tablet B opens table 5; tablet A sees it after syncing.
    const coke = b.products.find((p) => p.name === 'Coca Cola Tin')!
    const line = { productId: coke.id, name: coke.name, categoryId: coke.categoryId, qty: 2, unitPrice: coke.price, discount: 0 }
    b = saveOpenOrder(b, { id: 'o1', merchantId: M, tableId: 't-5', label: '5', orderType: 'dine_in', lines: [line], openedAt: '', openedBy: 'B' })
    b = await apply(b, syncOutlet(remote, b, M))
    expect(b.openOrders[0].dirty).toBe(false)
    a = await apply(a, syncOutlet(remote, a, M))
    expect(a.openOrders.map((o) => o.tableId)).toEqual(['t-5'])

    // Tablet A takes payment; the table clears on B after both sync.
    const owner = a.staff.find((s) => s.merchantId === M && s.role === 'owner')!
    const m = a.merchants.find((x) => x.id === M)!
    a = completeSale(a, { merchant: m, cashier: owner, lines: a.openOrders[0].lines, billDiscount: 0, orderType: 'dine_in', tableNo: '5', payments: [cash(600)], openOrderId: 'o1' }).db
    expect(a.cloud.closedOrders).toHaveLength(1)
    a = await apply(a, syncOutlet(remote, a, M))
    expect(a.sales[0].synced).toBe(true)
    expect(a.cloud.closedOrders).toHaveLength(0)
    expect(remote.tables.get('sales')!.size).toBe(1)
    b = await apply(b, syncOutlet(remote, b, M))
    expect(b.openOrders).toHaveLength(0)

    // Syncing again does not upload the sale again.
    remote.calls = []
    a = await apply(a, syncOutlet(remote, a, M))
    expect(remote.calls.some((c) => c.startsWith('upsert sales'))).toBe(false)

    // A menu price change by the owner reaches the tablet; the tablet cannot push menu changes.
    a = { ...a, products: a.products.map((p) => (p.id === coke.id ? { ...p, price: 350 } : p)) }
    a = markCatalogDirty(a, M)
    a = await apply(a, syncOutlet(remote, a, M))
    expect(a.cloud.links[M].catalogDirty).toBe(false)
    b = await apply(b, syncOutlet(remote, b, M))
    expect(b.products.find((p) => p.id === coke.id)!.price).toBe(350)
    b = markCatalogDirty({ ...b, products: b.products.map((p) => (p.id === coke.id ? { ...p, price: 1 } : p)) }, M)
    remote.calls = []
    b = await apply(b, syncOutlet(remote, b, M))
    expect(remote.calls.some((c) => c.startsWith('upsert products'))).toBe(false)
  })

  it('keeps a sale made while a sync is running', async () => {
    const remote = new FakeRemote()
    let a = seedDb()
    a = await apply(a, uploadBusiness(remote, a, M, 'b', 'B'))
    const m = a.merchants.find((x) => x.id === M)!
    const owner = a.staff.find((s) => s.merchantId === M && s.role === 'owner')!
    const coke = a.products.find((p) => p.name === 'Coca Cola Tin')!
    const line = { productId: coke.id, name: coke.name, qty: 1, unitPrice: coke.price, discount: 0 }
    a = completeSale(a, { merchant: m, cashier: owner, lines: [line], billDiscount: 0, orderType: 'counter', payments: [cash(300)] }).db
    const pending = syncOutlet(remote, a, M)
    a = completeSale(a, { merchant: m, cashier: owner, lines: [line], billDiscount: 0, orderType: 'counter', payments: [cash(300)] }).db
    a = (await pending)(a)
    expect(a.sales).toHaveLength(2)
    expect(a.sales.filter((s) => !s.synced)).toHaveLength(1)
  })
})

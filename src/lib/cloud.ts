// Cloud sync. The till stays local-first: it sells offline, and each sync uploads what it has not sent yet
// and downloads the menu and the shared table orders for its outlet.
import type { Category, Db, Merchant, ModifierGroup, OpenOrder, Product, Sale, Staff, TableDef, Till } from './types'

type Row = Record<string, unknown>

/** The few database calls sync needs. Supabase in the app, an in-memory fake in tests. */
export interface Remote {
  upsert(table: string, rows: Row[], onConflict?: string): Promise<void>
  select(table: string, match: Row): Promise<Row[]>
  rpc(fn: string, args: Row): Promise<void>
}

export async function hashPin(merchantId: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`${merchantId}:${pin}`)
  const buf = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ---------- mapping between the app's records and database rows ----------

const MERCHANT_COLUMNS = ['id', 'name', 'businessType'] as const
export const merchantToRow = (m: Merchant, brandId: string): Row => {
  const settings: Row = { ...m }
  MERCHANT_COLUMNS.forEach((k) => delete settings[k])
  return { id: m.id, brand_id: brandId, name: m.name, business_type: m.businessType, settings }
}
export const rowToMerchant = (r: Row): Merchant => ({ ...(r.settings as object), id: r.id, name: r.name, businessType: r.business_type } as Merchant)

export const categoryToRow = (c: Category, sort: number): Row => ({ id: c.id, merchant_id: c.merchantId, name: c.name, color: c.color, sort })
export const rowToCategory = (r: Row): Category => ({ id: r.id as string, merchantId: r.merchant_id as string, name: r.name as string, color: r.color as string })

export const groupToRow = (g: ModifierGroup): Row => ({ id: g.id, merchant_id: g.merchantId, name: g.name, options: g.options, min: g.min, max: g.max })
export const rowToGroup = (r: Row): ModifierGroup => ({ id: r.id as string, merchantId: r.merchant_id as string, name: r.name as string, options: r.options as ModifierGroup['options'], min: r.min as number, max: r.max as number })

export const productToRow = (p: Product, sort: number): Row => ({
  id: p.id, merchant_id: p.merchantId, category_id: p.categoryId, name: p.name, sku: p.sku, barcode: p.barcode, price: p.price, cost: p.cost,
  track_stock: p.trackStock, stock: p.stock, low_stock_at: p.lowStockAt, active: p.active, modifier_group_ids: p.modifierGroupIds, sort,
})
export const rowToProduct = (r: Row): Product => ({
  id: r.id as string, merchantId: r.merchant_id as string, categoryId: (r.category_id as string) ?? null, name: r.name as string,
  sku: r.sku as string, barcode: r.barcode as string, price: r.price as number, cost: r.cost as number, trackStock: r.track_stock as boolean,
  stock: r.stock as number, lowStockAt: r.low_stock_at as number, active: r.active as boolean, modifierGroupIds: (r.modifier_group_ids as string[]) ?? [],
})

export const tableToRow = (t: TableDef, sort: number): Row => ({ id: t.id, merchant_id: t.merchantId, section: t.section, name: t.name, sort })
export const rowToTable = (r: Row): TableDef => ({ id: r.id as string, merchantId: r.merchant_id as string, section: r.section as string, name: r.name as string })

export const staffToRow = async (s: Staff): Promise<Row> => ({
  id: s.id, merchant_id: s.merchantId, name: s.name, role: s.role, active: s.active !== false, pin_hash: s.pinHash ?? (await hashPin(s.merchantId, s.pin)),
})
export const rowToStaff = (r: Row): Staff => ({ id: r.id as string, merchantId: r.merchant_id as string, name: r.name as string, role: r.role as string, pin: '', pinHash: r.pin_hash as string, active: r.active !== false })

export const saleToRow = (s: Sale): Row => ({
  id: s.id, merchant_id: s.merchantId, number: s.number, created_at: s.createdAt, kind: s.kind ?? 'sale', status: s.status,
  cashier_id: s.cashierId, cashier_name: s.cashierName, order_type: s.orderType, table_no: s.tableNo ?? null, pax: s.pax ?? null,
  member_ref: s.memberRef ?? null, till_id: s.tillId ?? null, refund_of: s.refundOf ?? null,
  subtotal: s.subtotal, bill_discount: s.billDiscount, service_charge: s.serviceCharge, tax: s.tax, rounding: s.rounding, total: s.total,
  change: s.change, lines: s.lines, payments: s.payments, doc: { ...s, synced: true },
})
export const tillToRow = (t: Till): Row => ({ id: t.id, merchant_id: t.merchantId, opened_at: t.openedAt, closed_at: t.closedAt ?? null, doc: { ...t, synced: true } })
export const orderToRow = (o: OpenOrder): Row => ({ id: o.id, merchant_id: o.merchantId, table_id: o.tableId, doc: { ...o, dirty: false }, closed: false })
export const rowToOrder = (r: Row): OpenOrder => ({ ...(r.doc as OpenOrder), dirty: false })

// ---------- first link ----------

/** Owner: put a business that exists on this device into the cloud, under a brand. */
export async function uploadBusiness(remote: Remote, db: Db, merchantId: string, brandId: string, brandName: string): Promise<(d: Db) => Db> {
  const m = db.merchants.find((x) => x.id === merchantId)!
  await remote.rpc('create_brand', { brand_id: brandId, brand_name: brandName })
  await remote.upsert('merchants', [merchantToRow(m, brandId)])
  await pushCatalog(remote, db, merchantId)
  return (d) => ({ ...d, cloud: { ...d.cloud, links: { ...d.cloud.links, [merchantId]: { brandId, role: 'owner' } } } })
}

/** List the outlets the signed-in account can reach. */
export async function listOutlets(remote: Remote): Promise<{ merchant: Merchant; brandId: string }[]> {
  const rows = await remote.select('merchants', {})
  return rows.map((r) => ({ merchant: rowToMerchant(r), brandId: r.brand_id as string }))
}

/** Tablet: download an outlet from the cloud and keep it in sync from now on. */
export async function downloadOutlet(remote: Remote, merchantId: string, role: 'owner' | 'manager' | 'device'): Promise<(d: Db) => Db> {
  const [mRow] = await remote.select('merchants', { id: merchantId })
  if (!mRow) throw new Error('Outlet not found, or this account has no access to it.')
  const pull = await pullCatalog(remote, merchantId)
  const orders = (await remote.select('open_orders', { merchant_id: merchantId, closed: false })).map(rowToOrder)
  return (d) => {
    const next = pull({ ...d, merchants: [...d.merchants.filter((x) => x.id !== merchantId), rowToMerchant(mRow)] })
    return {
      ...next,
      openOrders: [...next.openOrders.filter((o) => o.merchantId !== merchantId), ...orders],
      cloud: { ...next.cloud, links: { ...next.cloud.links, [merchantId]: { brandId: mRow.brand_id as string, role, lastSync: new Date().toISOString() } } },
    }
  }
}

// ---------- regular sync ----------

async function pushCatalog(remote: Remote, db: Db, merchantId: string) {
  const mine = <T extends { merchantId: string }>(xs: T[]) => xs.filter((x) => x.merchantId === merchantId)
  const link = db.cloud.links[merchantId]
  const m = db.merchants.find((x) => x.id === merchantId)!
  if (link) await remote.upsert('merchants', [merchantToRow(m, link.brandId)])
  await remote.upsert('categories', mine(db.categories).map(categoryToRow))
  await remote.upsert('modifier_groups', mine(db.modifierGroups).map(groupToRow))
  await remote.upsert('products', mine(db.products).map(productToRow))
  await remote.upsert('dining_tables', mine(db.tables).map(tableToRow))
  await remote.upsert('staff', await Promise.all(mine(db.staff).map(staffToRow)))
}

async function pullCatalog(remote: Remote, merchantId: string): Promise<(d: Db) => Db> {
  const q = { merchant_id: merchantId }
  const [cats, groups, prods, tables, staff] = await Promise.all([
    remote.select('categories', q), remote.select('modifier_groups', q), remote.select('products', q),
    remote.select('dining_tables', q), remote.select('staff', q),
  ])
  const bySort = (a: Row, b: Row) => ((a.sort as number) ?? 0) - ((b.sort as number) ?? 0)
  const others = <T extends { merchantId: string }>(xs: T[]) => xs.filter((x) => x.merchantId !== merchantId)
  return (d) => ({
    ...d,
    categories: [...others(d.categories), ...cats.sort(bySort).map(rowToCategory)],
    modifierGroups: [...others(d.modifierGroups), ...groups.map(rowToGroup)],
    products: [...others(d.products), ...prods.sort(bySort).map(rowToProduct)],
    tables: [...others(d.tables), ...tables.sort(bySort).map(rowToTable)],
    // Keep the plain PIN of staff created on this device so they can still log in.
    staff: [...others(d.staff), ...staff.map((r) => {
      const local = d.staff.find((s) => s.id === r.id)
      return { ...rowToStaff(r), pin: local?.pin ?? '' }
    })],
  })
}

/**
 * One sync for one outlet. Reads a snapshot, talks to the cloud, and returns a change to apply to whatever
 * the local data is by then, so sales made during the sync are not lost.
 */
export async function syncOutlet(remote: Remote, db: Db, merchantId: string): Promise<(d: Db) => Db> {
  const link = db.cloud.links[merchantId]
  if (!link) return (d) => d

  // 1. Upload: sales, tills, open table orders, closed orders, menu edits.
  const sales = db.sales.filter((s) => s.merchantId === merchantId && !s.synced)
  if (sales.length) await remote.upsert('sales', sales.map(saleToRow))
  const tills = db.tills.filter((t) => t.merchantId === merchantId && t.synced !== true)
  if (tills.length) await remote.upsert('tills', tills.map(tillToRow))
  const dirtyOrders = db.openOrders.filter((o) => o.merchantId === merchantId && o.dirty)
  if (dirtyOrders.length) await remote.upsert('open_orders', dirtyOrders.map(orderToRow))
  const closed = db.cloud.closedOrders.filter((c) => c.merchantId === merchantId)
  if (closed.length) await remote.upsert('open_orders', closed.map((c) => ({ id: c.id, merchant_id: merchantId, table_id: null, doc: {}, closed: true })))
  const pushedCatalog = !!link.catalogDirty && link.role !== 'device'
  if (pushedCatalog) await pushCatalog(remote, db, merchantId)

  // 2. Download: settings, menu and stock, and the table orders other tablets have open.
  const [mRow] = await remote.select('merchants', { id: merchantId })
  const pull = await pullCatalog(remote, merchantId)
  const remoteOrders = (await remote.select('open_orders', { merchant_id: merchantId, closed: false })).map(rowToOrder)

  const sentSales = new Set(sales.map((s) => s.id))
  const sentTills = new Map(tills.map((t) => [t.id, JSON.stringify(t)]))
  const sentOrders = new Map(dirtyOrders.map((o) => [o.id, JSON.stringify(o)]))
  const sentClosed = new Set(closed.map((c) => c.id))
  return (d) => {
    // Anything changed again while the sync ran stays marked, and goes up next time.
    const keepLocal = d.openOrders.filter((o) => o.merchantId === merchantId && o.dirty && sentOrders.get(o.id) !== JSON.stringify(o))
    const closedNow = new Set(d.cloud.closedOrders.map((c) => c.id))
    const fromCloud = remoteOrders.filter((o) => !keepLocal.some((k) => k.id === o.id) && !closedNow.has(o.id))
    const next = pull(d)
    const currentLink = d.cloud.links[merchantId]
    return {
      ...next,
      merchants: mRow ? next.merchants.map((m) => (m.id === merchantId ? rowToMerchant(mRow) : m)) : next.merchants,
      sales: next.sales.map((s) => (sentSales.has(s.id) ? { ...s, synced: true } : s)),
      tills: next.tills.map((t) => (sentTills.get(t.id) === JSON.stringify(t) ? { ...t, synced: true } : t)),
      openOrders: [...next.openOrders.filter((o) => o.merchantId !== merchantId), ...keepLocal, ...fromCloud],
      cloud: {
        closedOrders: next.cloud.closedOrders.filter((c) => !sentClosed.has(c.id)),
        links: { ...next.cloud.links, [merchantId]: { ...currentLink, lastSync: new Date().toISOString(), lastError: undefined, catalogDirty: pushedCatalog ? false : currentLink.catalogDirty } },
      },
    }
  }
}

/** Mark that the menu or settings changed here, so the next sync uploads them. */
export const markCatalogDirty = (d: Db, merchantId: string): Db =>
  d.cloud.links[merchantId] ? { ...d, cloud: { ...d.cloud, links: { ...d.cloud.links, [merchantId]: { ...d.cloud.links[merchantId], catalogDirty: true } } } } : d

export const pendingCount = (d: Db, merchantId: string) =>
  d.sales.filter((s) => s.merchantId === merchantId && !s.synced).length

/** Change the menu, staff or settings of an outlet, and queue the change for upload. */
export const catalogChange = (merchantId: string, fn: (d: Db) => Db) => (d: Db) => markCatalogDirty(fn(d), merchantId)

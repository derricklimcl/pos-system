// Starter menus for a new business, so the owner edits a working example instead of a blank screen.
// Everything gets fresh ids, because ids are shared across all businesses in the cloud.
import type { BusinessType, Category, Db, ModifierGroup, Product, TableDef } from './types'
import { uid } from './id'

const sen = (rm: number) => Math.round(rm * 100)
type Item = [name: string, price: number, opts?: { stock?: number; barcode?: string; mods?: string[] }]
interface Template { categories: { name: string; color: string; items: Item[] }[]; modifiers?: { name: string; min: number; max: number; options: [string, number][] }[]; tables?: { section: string; count: number } }

export const TEMPLATES: Record<BusinessType, Template> = {
  fnb: {
    modifiers: [
      { name: 'Ice', min: 0, max: 1, options: [['Less ice', 0], ['No ice', 0], ['More ice', 0]] },
      { name: 'Sugar', min: 0, max: 1, options: [['Less sweet', 0], ['No sugar', 0]] },
      { name: 'Add-ons', min: 0, max: 0, options: [['Add egg', 1.5], ['Extra rice', 1], ['Extra spicy', 0]] },
    ],
    tables: { section: 'Main', count: 12 },
    categories: [
      { name: 'Drinks', color: '#0369a1', items: [['Kopi', 2.5, { mods: ['Ice', 'Sugar'] }], ['Teh Tarik', 2.8, { mods: ['Ice', 'Sugar'] }], ['Milo', 3.5, { mods: ['Ice', 'Sugar'] }], ['Mineral Water', 1.5, { stock: 48 }]] },
      { name: 'Rice', color: '#b45309', items: [['Nasi Lemak', 6.5, { mods: ['Add-ons'] }], ['Chicken Rice', 8.9, { mods: ['Add-ons'] }], ['Fried Rice', 9.5, { mods: ['Add-ons'] }]] },
      { name: 'Noodles', color: '#15803d', items: [['Mee Goreng', 8.5, { mods: ['Add-ons'] }], ['Wantan Mee', 8.9, { mods: ['Add-ons'] }]] },
      { name: 'Snacks', color: '#be123c', items: [['Roti Bakar', 3.5], ['Half-boiled Eggs', 3.2]] },
    ],
  },
  retail: {
    categories: [
      { name: 'Beverages', color: '#0369a1', items: [['Mineral Water 1.5L', 2.2, { stock: 24 }], ['Soft Drink Can', 2.5, { stock: 48 }]] },
      { name: 'Groceries', color: '#15803d', items: [['Bread', 4.3, { stock: 12 }], ['Eggs (10)', 5.2, { stock: 20 }], ['Rice 5kg', 21, { stock: 10 }]] },
      { name: 'Household', color: '#be123c', items: [['Tissue Box', 3.9, { stock: 30 }], ['Dish Soap', 6.5, { stock: 12 }]] },
    ],
  },
  services: {
    modifiers: [{ name: 'Length', min: 0, max: 1, options: [['Short', 0], ['Medium', 10], ['Long', 20]] }],
    categories: [
      { name: 'Services', color: '#7c3aed', items: [['Haircut', 25, { mods: ['Length'] }], ['Wash & Blow', 20, { mods: ['Length'] }], ['Hair Colour', 120, { mods: ['Length'] }]] },
      { name: 'Products', color: '#0369a1', items: [['Shampoo', 35, { stock: 10 }], ['Hair Oil', 28, { stock: 10 }]] },
    ],
  },
}

/** Adds the starter menu for this kind of business to a merchant. */
export function applyTemplate(db: Db, merchantId: string, type: BusinessType): Db {
  const t = TEMPLATES[type]
  const groups: ModifierGroup[] = (t.modifiers ?? []).map((g) => ({
    id: uid(), merchantId, name: g.name, min: g.min, max: g.max,
    options: g.options.map(([name, price]) => ({ id: uid(), name, price: sen(price) })),
  }))
  const gid = (name: string) => groups.find((g) => g.name === name)!.id
  const categories: Category[] = []
  const products: Product[] = []
  t.categories.forEach((c, ci) => {
    const cat: Category = { id: uid(), merchantId, name: c.name, color: c.color }
    categories.push(cat)
    c.items.forEach(([name, price, o], ii) => products.push({
      id: uid(), merchantId, categoryId: cat.id, name, sku: `${ci + 1}${String(ii + 1).padStart(3, '0')}`, barcode: o?.barcode ?? '',
      price: sen(price), cost: 0, trackStock: o?.stock !== undefined, stock: o?.stock ?? 0, lowStockAt: o?.stock ? Math.max(2, Math.round(o.stock / 5)) : 0,
      active: true, modifierGroupIds: (o?.mods ?? []).map(gid),
    }))
  })
  const tables: TableDef[] = t.tables ? Array.from({ length: t.tables.count }, (_, i) => ({ id: uid(), merchantId, section: t.tables!.section, name: String(i + 1) })) : []
  return {
    ...db,
    categories: [...db.categories, ...categories],
    products: [...db.products, ...products],
    modifierGroups: [...db.modifierGroups, ...groups],
    tables: [...db.tables, ...tables],
  }
}

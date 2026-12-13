import type { Category, Db, Merchant, ModifierGroup, PaymentType, Product, Staff, TableDef } from './types'
import { JIAK88_MENU, JIAK88_MODIFIERS } from './seed-jiak88'
import { defaultRoles } from './roles'

const sen = (rm: string | number) => Math.round(Number(rm) * 100)

export const defaultPaymentTypes = (): PaymentType[] => [
  { id: 'pt-cash', name: 'Cash', kind: 'cash', rounding: true, active: true },
  { id: 'pt-visa', name: 'Visa', kind: 'card', rounding: false, active: true },
  { id: 'pt-master', name: 'Master', kind: 'card', rounding: false, active: true },
  { id: 'pt-duitnow', name: 'DuitNow QR', kind: 'qr', rounding: false, active: true },
  { id: 'pt-tng', name: "Touch 'n Go", kind: 'ewallet', rounding: false, active: true },
  { id: 'pt-voucher', name: 'Voucher', kind: 'voucher', rounding: false, active: true },
  { id: 'pt-others', name: 'Others', kind: 'other', rounding: false, active: true },
]

const base = {
  taxRegNo: '', serviceCharge: 0, roles: defaultRoles(),
  voidReasons: ['Wrong item keyed in', 'Customer cancelled', 'Item not available', 'Duplicate order'],
}

// Jiak88 SS15: the real menu from its current POS. Tax set to 0 until confirmed.
const jiak88: Merchant = {
  ...base,
  id: 'm-jiak88-ss15',
  name: 'Jiak88 SS15',
  businessType: 'fnb',
  address: 'SS15, Subang Jaya',
  phone: '',
  taxRate: 0,
  taxInclusive: true,
  receiptFooter: 'Thank you! Earn coins with the Jiak88 Reward Wallet.',
  monthlyTarget: 0,
  paymentTypes: defaultPaymentTypes().filter((p) => p.id !== 'pt-tng' && p.id !== 'pt-duitnow')
    .concat([{ id: 'pt-cheque', name: 'Cheque', kind: 'other', rounding: false, active: true }]),
  discounts: [
    { id: 'd-staff', name: 'Staff 20%', type: 'percent', value: 20, cap: 0, categoryIds: [], active: true },
    { id: 'd-drinks', name: 'Drinks 10%', type: 'percent', value: 10, cap: sen(5), categoryIds: ['c-j-0', 'c-j-1'], active: true },
  ],
  presetRemarks: ['Bungkus', 'Separate bill', 'Serve first', 'Serve later', 'No vegetables'],
  features: { tables: true, stock: true },
}

// A retail example, to show the same POS serving shops.
const mart: Merchant = {
  ...base,
  id: 'm-mart',
  name: 'Mini Mart Pandan (Demo)',
  businessType: 'retail',
  address: '8 Jalan Pandan Jaya, Kuala Lumpur',
  phone: '03-9200 5678',
  taxRate: 0,
  taxInclusive: true,
  receiptFooter: 'Goods sold are not returnable without receipt.',
  monthlyTarget: sen(30000),
  paymentTypes: defaultPaymentTypes(),
  discounts: [{ id: 'd-member', name: 'Member 5%', type: 'percent', value: 5, cap: sen(10), categoryIds: [], active: true }],
  presetRemarks: [],
  features: { tables: false, stock: true },
}

const STOCKED = new Set(['Softdrink', 'Beer'])

export function seedDb(): Db {
  const categories: Category[] = []
  const products: Product[] = []
  const modifierGroups: ModifierGroup[] = JIAK88_MODIFIERS.map((g, gi) => ({
    id: `mg-j-${gi}`, merchantId: jiak88.id, name: g.name, min: g.min, max: g.max,
    options: g.options.split(',').map((o, oi) => { const [name, price] = o.trim().split('|'); return { id: `mo-j-${gi}-${oi}`, name, price: sen(price) } }),
  }))
  const groupId = (name: string) => modifierGroups.find((g) => g.name === name)!.id

  JIAK88_MENU.forEach((c, ci) => {
    const catId = `c-j-${ci}`
    categories.push({ id: catId, merchantId: jiak88.id, name: c.category, color: c.color })
    c.items.trim().split('\n').forEach((line, ii) => {
      const [name, price] = line.split('|')
      const mods = name === 'Sausage Combo 3 pcs' ? [groupId('Sausage Combo 3 pcs')] : c.modifiers.filter((m) => m !== 'Sausage Combo 3 pcs').map(groupId)
      const stocked = STOCKED.has(c.category) && !name.includes('3 Bottle') && !name.includes('Service')
      products.push({
        id: `p-j-${ci}-${ii}`, merchantId: jiak88.id, categoryId: catId, name: name.trim(),
        sku: `J${ci + 1}${String(ii + 1).padStart(3, '0')}`, barcode: '', price: sen(price), cost: 0,
        trackStock: stocked, stock: stocked ? 48 : 0, lowStockAt: stocked ? 12 : 0, active: true, modifierGroupIds: mods,
      })
    })
  })

  const martCats: [string, string, string][] = [['c-bev', 'Beverages', '#0369a1'], ['c-groc', 'Groceries', '#15803d'], ['c-house', 'Household', '#be123c']]
  martCats.forEach(([id, name, color]) => categories.push({ id, merchantId: mart.id, name, color }))
  const martItems: [string, string, number, number, string, number][] = [
    ['c-bev', 'Mineral Water 1.5L', 2.2, 120, '9555555000011', 1.2],
    ['c-bev', 'Coke 1.5L', 5.9, 40, '5449000054227', 4.1],
    ['c-bev', 'Milo 1kg', 26.9, 15, '9556001022002', 21.5],
    ['c-groc', 'Rice 5kg', 21.0, 25, '9555000100508', 17.0],
    ['c-groc', 'Eggs (10)', 5.2, 30, '9555000200100', 4.0],
    ['c-groc', 'Gardenia Bread', 4.3, 18, '9556404000019', 3.4],
    ['c-groc', 'Condensed Milk', 4.1, 36, '9556001133008', 3.0],
    ['c-house', 'Dish Soap 900ml', 6.5, 20, '9555000300777', 4.6],
    ['c-house', 'Tissue Box', 3.9, 50, '9555000300111', 2.5],
    ['c-house', 'Batteries AA (4)', 9.9, 4, '9555000300999', 6.0],
  ]
  martItems.forEach(([cat, name, price, stock, barcode, cost], i) => products.push({
    id: `p-m-${i}`, merchantId: mart.id, categoryId: cat, name, sku: `MM${String(i + 1).padStart(4, '0')}`, barcode,
    price: sen(price), cost: sen(cost), trackStock: true, stock, lowStockAt: Math.max(3, Math.round(stock / 5)), active: true, modifierGroupIds: [],
  }))

  const tables: TableDef[] = [
    ...Array.from({ length: 60 }, (_, i) => ({ id: `t-${i + 1}`, merchantId: jiak88.id, section: 'Section One', name: String(i + 1) })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `t-s${i + 1}`, merchantId: jiak88.id, section: 'Stall', name: `S${i + 1}` })),
  ]

  const staff: Staff[] = [
    { id: 's-j-owner', merchantId: jiak88.id, name: 'Owner', pin: '1111', role: 'owner' },
    { id: 's-j-cash', merchantId: jiak88.id, name: 'Cashier 1', pin: '2222', role: 'cashier' },
    { id: 's-j-waiter', merchantId: jiak88.id, name: 'Waiter 1', pin: '3333', role: 'waiter' },
    { id: 's-mart-owner', merchantId: mart.id, name: 'Owner', pin: '1111', role: 'owner' },
    { id: 's-mart-cash', merchantId: mart.id, name: 'Kumar', pin: '2222', role: 'cashier' },
  ]
  return {
    version: 4, demo: true, cloud: { links: {}, closedOrders: [] }, merchants: [jiak88, mart], categories, products, staff, sales: [], counters: {},
    modifierGroups, tables, openOrders: [], tills: [],
  }
}

/** A fresh device with no businesses yet: the live app starts here. */
export function emptyDb(): Db {
  return { version: 4, cloud: { links: {}, closedOrders: [] }, merchants: [], categories: [], products: [], staff: [], sales: [], counters: {}, modifierGroups: [], tables: [], openOrders: [], tills: [] }
}

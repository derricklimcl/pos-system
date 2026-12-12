import type { Category, Db, Merchant, Product, Staff } from './types'

// Demo data: one F&B business and one retail shop, to show the same POS serving different trades.
const cafe: Merchant = {
  id: 'm-kopi',
  name: 'Kopi Corner (Demo)',
  businessType: 'fnb',
  address: '12 Jalan SS15/4, Subang Jaya',
  phone: '03-5600 1234',
  taxRegNo: '',
  taxRate: 6,
  taxInclusive: false,
  serviceCharge: 0,
  receiptFooter: 'Terima kasih! Earn coins with the Reward Wallet.',
  features: { tables: true, stock: true },
}
const mart: Merchant = {
  id: 'm-mart',
  name: 'Mini Mart Pandan (Demo)',
  businessType: 'retail',
  address: '8 Jalan Pandan Jaya, Kuala Lumpur',
  phone: '03-9200 5678',
  taxRegNo: '',
  taxRate: 0,
  taxInclusive: true,
  serviceCharge: 0,
  receiptFooter: 'Goods sold are not returnable without receipt.',
  features: { tables: false, stock: true },
}

const cat = (merchantId: string, id: string, name: string, color: string): Category => ({ id, merchantId, name, color })
let n = 0
const prod = (
  merchantId: string, categoryId: string, name: string, price: number,
  stock = 0, barcode = '', cost = 0,
): Product => ({
  id: `p-${merchantId}-${++n}`, merchantId, categoryId, name,
  sku: `${merchantId === cafe.id ? 'KC' : 'MM'}${String(n).padStart(4, '0')}`,
  barcode, price: Math.round(price * 100), cost: Math.round(cost * 100),
  trackStock: stock > 0, stock, lowStockAt: stock > 0 ? Math.max(3, Math.round(stock / 5)) : 0, active: true,
})

export function seedDb(): Db {
  n = 0
  const categories = [
    cat(cafe.id, 'c-drinks', 'Drinks', '#b45309'),
    cat(cafe.id, 'c-food', 'Food', '#15803d'),
    cat(cafe.id, 'c-snacks', 'Snacks', '#7c3aed'),
    cat(mart.id, 'c-bev', 'Beverages', '#0369a1'),
    cat(mart.id, 'c-groc', 'Groceries', '#15803d'),
    cat(mart.id, 'c-house', 'Household', '#be123c'),
  ]
  const products = [
    prod(cafe.id, 'c-drinks', 'Kopi O', 2.2),
    prod(cafe.id, 'c-drinks', 'Kopi C', 2.8),
    prod(cafe.id, 'c-drinks', 'Teh Tarik', 3.0),
    prod(cafe.id, 'c-drinks', 'Milo Ais', 4.0),
    prod(cafe.id, 'c-drinks', '100 Plus (can)', 3.5, 48, '9556001001234', 1.8),
    prod(cafe.id, 'c-drinks', 'Coke (can)', 3.5, 48, '5449000000996', 1.8),
    prod(cafe.id, 'c-food', 'Nasi Lemak Biasa', 6.5),
    prod(cafe.id, 'c-food', 'Kaya Toast Set', 7.9),
    prod(cafe.id, 'c-food', 'Mee Goreng Mamak', 9.0),
    prod(cafe.id, 'c-food', 'Roti Bakar', 4.5),
    prod(cafe.id, 'c-snacks', 'Curry Puff', 2.0, 30, '', 0.9),
    prod(cafe.id, 'c-snacks', 'Nian Gao', 2.5, 20, '', 1.1),
    prod(mart.id, 'c-bev', 'Mineral Water 1.5L', 2.2, 120, '9555555000011', 1.2),
    prod(mart.id, 'c-bev', 'Coke 1.5L', 5.9, 40, '5449000054227', 4.1),
    prod(mart.id, 'c-bev', 'Milo 1kg', 26.9, 15, '9556001022002', 21.5),
    prod(mart.id, 'c-groc', 'Rice 5kg', 21.0, 25, '9555000100508', 17.0),
    prod(mart.id, 'c-groc', 'Eggs (10)', 5.2, 30, '9555000200100', 4.0),
    prod(mart.id, 'c-groc', 'Gardenia Bread', 4.3, 18, '9556404000019', 3.4),
    prod(mart.id, 'c-groc', 'Condensed Milk', 4.1, 36, '9556001133008', 3.0),
    prod(mart.id, 'c-house', 'Dish Soap 900ml', 6.5, 20, '9555000300777', 4.6),
    prod(mart.id, 'c-house', 'Tissue Box', 3.9, 50, '9555000300111', 2.5),
    prod(mart.id, 'c-house', 'Batteries AA (4)', 9.9, 4, '9555000300999', 6.0),
  ]
  const staff: Staff[] = [
    { id: 's-kopi-owner', merchantId: cafe.id, name: 'Owner', pin: '1111', role: 'owner' },
    { id: 's-kopi-cash', merchantId: cafe.id, name: 'Aisyah', pin: '2222', role: 'cashier' },
    { id: 's-mart-owner', merchantId: mart.id, name: 'Owner', pin: '1111', role: 'owner' },
    { id: 's-mart-cash', merchantId: mart.id, name: 'Kumar', pin: '2222', role: 'cashier' },
  ]
  return { version: 1, merchants: [cafe, mart], categories, products, staff, sales: [], counters: {} }
}

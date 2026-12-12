// All money is stored as whole sen (cents) to avoid rounding errors. RM 12.50 = 1250.
export type Money = number

export type BusinessType = 'retail' | 'fnb' | 'services'

export interface Merchant {
  id: string
  name: string
  businessType: BusinessType
  address: string
  phone: string
  /** SST registration number, shown on receipts when set. */
  taxRegNo: string
  /** Tax rate in percent, e.g. 6 for 6% service tax. 0 = no tax. */
  taxRate: number
  /** true: prices already include tax. false: tax is added on top at checkout. */
  taxInclusive: boolean
  /** Service charge in percent (common in F&B). 0 = none. */
  serviceCharge: number
  receiptFooter: string
  features: {
    /** Dine-in table numbers on orders (F&B). */
    tables: boolean
    /** Track stock levels and warn when low. */
    stock: boolean
  }
}

export interface Category {
  id: string
  merchantId: string
  name: string
  color: string
}

export interface Product {
  id: string
  merchantId: string
  categoryId: string | null
  name: string
  sku: string
  barcode: string
  price: Money
  cost: Money
  trackStock: boolean
  stock: number
  lowStockAt: number
  active: boolean
}

export type StaffRole = 'owner' | 'manager' | 'cashier'

export interface Staff {
  id: string
  merchantId: string
  name: string
  pin: string
  role: StaffRole
}

export type PaymentMethod = 'cash' | 'qr' | 'card' | 'ewallet'

export interface Payment {
  method: PaymentMethod
  amount: Money
  reference?: string
}

export interface SaleLine {
  productId: string
  name: string
  qty: number
  unitPrice: Money
  /** Discount on this line, in sen (already multiplied by qty). */
  discount: Money
  note?: string
}

export type OrderType = 'counter' | 'dine_in' | 'takeaway'

export interface Sale {
  id: string
  merchantId: string
  number: string
  createdAt: string
  cashierId: string
  cashierName: string
  orderType: OrderType
  tableNo?: string
  /** Reward wallet member ID or phone, for linking points later. */
  memberRef?: string
  lines: SaleLine[]
  /** Discount on the whole bill, in sen. */
  billDiscount: Money
  subtotal: Money
  serviceCharge: Money
  tax: Money
  rounding: Money
  total: Money
  payments: Payment[]
  change: Money
  status: 'completed' | 'voided'
  voidedBy?: string
  voidReason?: string
  /** false until the sale is sent to the cloud (sync arrives in a later version). */
  synced: boolean
}

export interface Db {
  version: 1
  merchants: Merchant[]
  categories: Category[]
  products: Product[]
  staff: Staff[]
  sales: Sale[]
  /** Next receipt number per merchant. */
  counters: Record<string, number>
}

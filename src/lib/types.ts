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
  /** Payment buttons shown at checkout, in order. */
  paymentTypes: PaymentType[]
  /** Preset discounts the cashier can pick. */
  discounts: PresetDiscount[]
  /** Staff roles and what each may do. */
  roles: Role[]
  /** Monthly sales target in sen, 0 = none. */
  monthlyTarget: Money
  /** Reasons offered when voiding. */
  voidReasons: string[]
  /** Quick notes offered on an item, e.g. "Bungkus", "Separate bill". */
  presetRemarks: string[]
  features: {
    /** Dine-in table numbers on orders (F&B). */
    tables: boolean
    /** Track stock levels and warn when low. */
    stock: boolean
  }
}

export type PaymentKind = 'cash' | 'card' | 'qr' | 'ewallet' | 'voucher' | 'other'

export interface PaymentType {
  id: string
  name: string
  kind: PaymentKind
  /** Round the bill to 5 sen when the whole bill is paid with rounding types. */
  rounding: boolean
  active: boolean
}

export interface PresetDiscount {
  id: string
  name: string
  type: 'percent' | 'amount'
  /** Percent (e.g. 10) or amount in sen. */
  value: number
  /** Most it can take off, in sen. 0 = no cap. */
  cap: Money
  /** Only these categories count. Empty = whole bill. */
  categoryIds: string[]
  active: boolean
  /** Only offered from / until these dates (YYYY-MM-DD), if set. */
  from?: string
  to?: string
}

export interface ModifierOption {
  id: string
  name: string
  price: Money
}

export interface ModifierGroup {
  id: string
  merchantId: string
  name: string
  options: ModifierOption[]
  /** Must pick at least this many (0 = optional). */
  min: number
  /** Can pick at most this many (0 = any number). */
  max: number
}

export interface TableDef {
  id: string
  merchantId: string
  section: string
  name: string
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
  modifierGroupIds: string[]
}

export const PERMISSIONS = {
  give_discounts: 'Give discounts',
  open_items: 'Sell open items (type a name and price)',
  transfer_tables: 'Move orders between tables',
  void_sales: 'Void sales',
  issue_refunds: 'Issue refunds',
  manage_till: 'Open and close the till, pay in / pay out',
  view_reports: 'View day report',
  manage_products: 'Edit products and stock',
  manage_settings: 'Change settings and staff',
} as const
export type Permission = keyof typeof PERMISSIONS

export interface Role {
  id: string
  name: string
  permissions: Permission[]
}

export interface Staff {
  id: string
  merchantId: string
  name: string
  /** Plain PIN for staff created on this device; empty for staff downloaded from the cloud. */
  pin: string
  /** SHA-256 of "merchantId:pin", as stored in the cloud. */
  pinHash?: string
  /** false once removed. Kept so the removal reaches other devices. */
  active?: boolean
  /** Role id from the merchant's roles. 'owner' always has every permission. */
  role: string
}

export interface Payment {
  typeId: string
  name: string
  kind: PaymentKind
  rounding: boolean
  amount: Money
  reference?: string
}

export interface ChosenModifier {
  group: string
  name: string
  price: Money
}

export interface SaleLine {
  productId: string
  name: string
  categoryId?: string | null
  qty: number
  /** Item price before modifiers. */
  unitPrice: Money
  modifiers?: ChosenModifier[]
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
  /** Lezeki member's phone (or what was typed), shown on the receipt. */
  memberRef?: string
  /** Lezeki coins for this sale: earned when sent, given back on void. */
  lezeki?: {
    /** The member as Lezeki knows them: phone, or a scanned code. */
    member: string
    name?: string
    /** Coins earned, once Lezeki confirmed (sent again until then). */
    earned?: string
    /** Lezeki was told about the void. */
    voided?: boolean
    /** Lezeki refused (e.g. not a member); not retried. */
    error?: string
  }
  lines: SaleLine[]
  /** Discount on the whole bill, in sen. */
  billDiscount: Money
  discountName?: string
  tillId?: string
  subtotal: Money
  serviceCharge: Money
  tax: Money
  rounding: Money
  total: Money
  payments: Payment[]
  change: Money
  /** Number of diners (F&B). */
  pax?: number
  /** 'refund' records money given back for an earlier sale; its amounts are negative. */
  kind?: 'sale' | 'refund'
  refundOf?: string
  refundedBy?: string
  refundReason?: string
  status: 'completed' | 'voided'
  voidedBy?: string
  voidReason?: string
  /** false until the sale is sent to the cloud (sync arrives in a later version). */
  synced: boolean
}

/** An order kept open on a table (or a held counter order) until it is paid. */
export interface OpenOrder {
  id: string
  merchantId: string
  tableId: string | null
  label: string
  orderType: OrderType
  lines: SaleLine[]
  openedAt: string
  openedBy: string
  pax?: number
  /** Changed on this device and not yet uploaded. */
  dirty?: boolean
}

export type StaffRole = string

export interface PayInOut {
  type: 'in' | 'out'
  amount: Money
  reason: string
  at: string
  by: string
}

/** One cash drawer session, from opening float to close with a cash count. */
export interface Till {
  id: string
  merchantId: string
  openedAt: string
  openedBy: string
  openingFloat: Money
  payInOut: PayInOut[]
  closedAt?: string
  closedBy?: string
  countedCash?: Money
  expectedCash?: Money
  synced?: boolean
}

/** How a business on this device is linked to the cloud. */
export interface CloudLink {
  brandId: string
  /** 'device' tablets upload sales but cannot change the menu. */
  role: 'owner' | 'manager' | 'device'
  lastSync?: string
  lastError?: string
  /** Menu or settings changed here and not yet uploaded (owners and managers only). */
  catalogDirty?: boolean
}

export interface CloudState {
  links: Record<string, CloudLink>
  /** Open orders paid or cleared here, to mark closed in the cloud. */
  closedOrders: { id: string; merchantId: string }[]
}

export interface Db {
  version: 4
  merchants: Merchant[]
  categories: Category[]
  products: Product[]
  staff: Staff[]
  sales: Sale[]
  modifierGroups: ModifierGroup[]
  tables: TableDef[]
  openOrders: OpenOrder[]
  tills: Till[]
  cloud: CloudState
  /** Next receipt number per merchant. */
  counters: Record<string, number>
  /** true when this device holds the sample businesses (Try the demo). */
  demo?: boolean
}

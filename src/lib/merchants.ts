import type { BusinessType, Db, Merchant, Staff } from './types'
import { uid } from './id'
import { defaultPaymentTypes } from './seed'
import { defaultRoles } from './roles'

/** Sensible starting settings per kind of business. Everything can be changed later in Settings. */
export function newMerchant(name: string, businessType: BusinessType): Merchant {
  return {
    id: uid(), name, businessType, address: '', phone: '', taxRegNo: '',
    taxRate: 0, taxInclusive: true, serviceCharge: 0,
    receiptFooter: 'Thank you!',
    paymentTypes: defaultPaymentTypes(),
    discounts: [],
    roles: defaultRoles(),
    monthlyTarget: 0,
    voidReasons: ['Wrong item keyed in', 'Customer cancelled'],
    presetRemarks: [],
    features: { tables: businessType === 'fnb', stock: businessType !== 'services' },
  }
}

export function registerMerchant(db: Db, name: string, type: BusinessType, ownerName: string, pin: string): { db: Db; owner: Staff } {
  const m = newMerchant(name.trim(), type)
  const owner: Staff = { id: uid(), merchantId: m.id, name: ownerName.trim() || 'Owner', pin, role: 'owner' }
  return { db: { ...db, merchants: [...db.merchants, m], staff: [...db.staff, owner] }, owner }
}

export const pinTaken = (db: Db, merchantId: string, pin: string, exceptId?: string) =>
  db.staff.some((s) => s.merchantId === merchantId && s.pin === pin && s.id !== exceptId)

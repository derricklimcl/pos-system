import type { Merchant, Permission, Role, Staff } from './types'
import { PERMISSIONS } from './types'

const ALL = Object.keys(PERMISSIONS) as Permission[]

export const defaultRoles = (): Role[] => [
  { id: 'owner', name: 'Owner', permissions: ALL },
  { id: 'manager', name: 'Manager', permissions: ALL.filter((p) => p !== 'manage_settings') },
  { id: 'supervisor', name: 'Supervisor', permissions: ['give_discounts', 'open_items', 'transfer_tables', 'void_sales', 'manage_till', 'view_reports'] },
  { id: 'cashier', name: 'Cashier', permissions: ['give_discounts', 'open_items', 'transfer_tables', 'manage_till'] },
  { id: 'waiter', name: 'Waiter', permissions: ['transfer_tables'] },
]

export const roleOf = (m: Merchant, s: Staff) => m.roles.find((r) => r.id === s.role)

/** Owners can do everything, whatever their role lists. */
export const can = (m: Merchant, s: Staff, p: Permission) => s.role === 'owner' || !!roleOf(m, s)?.permissions.includes(p)

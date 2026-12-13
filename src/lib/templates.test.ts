import { describe, expect, it } from 'vitest'
import { emptyDb } from './seed'
import { registerMerchant } from './merchants'
import { applyTemplate } from './templates'
import type { BusinessType } from './types'

describe('starter templates', () => {
  for (const type of ['fnb', 'retail', 'services'] as BusinessType[]) {
    it(`${type}: gives a new business its own menu with fresh ids`, () => {
      const a = registerMerchant(emptyDb(), 'A', type, 'Ann', '1234')
      const b = registerMerchant(a.db, 'B', type, 'Ben', '1234')
      const db = applyTemplate(applyTemplate(b.db, a.owner.merchantId, type), b.owner.merchantId, type)
      const ids = [...db.products, ...db.categories, ...db.modifierGroups, ...db.tables].map((x) => x.id)
      expect(new Set(ids).size).toBe(ids.length)
      const mine = db.products.filter((p) => p.merchantId === a.owner.merchantId)
      expect(mine.length).toBeGreaterThan(4)
      const groups = new Set(db.modifierGroups.map((g) => g.id))
      for (const p of db.products) {
        expect(db.categories.find((c) => c.id === p.categoryId)?.merchantId).toBe(p.merchantId)
        p.modifierGroupIds.forEach((g) => expect(groups.has(g)).toBe(true))
      }
      expect(db.tables.length > 0).toBe(type === 'fnb')
    })
  }
})

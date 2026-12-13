import { useSyncExternalStore } from 'react'
import type { Db } from './types'
import { emptyDb, seedDb } from './seed'

// Local-first store: everything is saved on this device, so the till keeps working with no internet.
// A later version adds cloud sync (Supabase) and an API for other apps; sales carry `synced: false` until then.
const KEY = 'pos-system:db:v3'

function storage(): Storage | null {
  try {
    const s = globalThis.localStorage
    s.setItem('__t', '1'); s.removeItem('__t')
    return s
  } catch { return null }
}

function load(): Db {
  const s = storage()
  const raw = s?.getItem(KEY)
  if (raw) {
    try {
      const db = JSON.parse(raw) as Db
      if (db.version === 4) return db
      // v3 -> v4 added cloud sync state only.
      if ((db.version as number) === 3) return { ...db, version: 4, cloud: { links: {}, closedOrders: [] } }
    } catch { /* fall through to seed */ }
  }
  // The clickable demo opens with sample businesses; the live app starts empty for a new business.
  return import.meta.env.MODE === 'demo' || import.meta.env.MODE === 'test' ? seedDb() : emptyDb()
}

let db: Db = load()
const listeners = new Set<() => void>()

export function getDb() { return db }

/** Apply a change. The updater must return a new object for anything it changes. */
export function update(fn: (d: Db) => Db) {
  db = fn(db)
  storage()?.setItem(KEY, JSON.stringify(db))
  listeners.forEach((l) => l())
}

export function resetDemo() { update(() => seedDb()) }
/** Load the sample businesses next to any real ones already on this device. */
export function loadDemo() {
  update((d) => {
    const s = seedDb()
    const have = new Set(d.merchants.map((m) => m.id))
    const keep = <T extends { merchantId: string }>(xs: T[]) => xs.filter((x) => !have.has(x.merchantId))
    return {
      ...d, demo: true,
      merchants: [...d.merchants, ...s.merchants.filter((m) => !have.has(m.id))],
      categories: [...d.categories, ...keep(s.categories)], products: [...d.products, ...keep(s.products)],
      staff: [...d.staff, ...keep(s.staff)], modifierGroups: [...d.modifierGroups, ...keep(s.modifierGroups)], tables: [...d.tables, ...keep(s.tables)],
    }
  })
}

/** Subscribe a component to the store. Derive lists with useMemo, not inside a selector. */
export function useDb(): Db {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    () => db,
  )
}

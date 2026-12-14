import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// All POS tables live in the `pos` section of the shared Lezeki Ecosystem database.
type PosClient = SupabaseClient<any, 'pos', 'pos'>
import type { Remote } from './cloud'

// Where the cloud database is. Set at build time (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) or on the
// device in Settings > Cloud. The anon key is meant to be public; access is controlled by sign-in and the
// database's access rules.
const KEY = 'pos-system:cloud-config'

export interface CloudConfig { url: string; anonKey: string }

export function getCloudConfig(): CloudConfig | null {
  try {
    const saved = globalThis.localStorage?.getItem(KEY)
    if (saved) return JSON.parse(saved)
  } catch { /* storage blocked */ }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  return url && anonKey ? { url, anonKey } : null
}

export function setCloudConfig(c: CloudConfig) {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(c)) } catch { /* storage blocked */ }
  client = null
}

let client: PosClient | null = null
export function supabase(): PosClient | null {
  const c = getCloudConfig()
  if (!c) return null
  if (!client) client = createClient(c.url, c.anonKey, { db: { schema: 'pos' }, auth: { persistSession: true, autoRefreshToken: true } })
  return client
}

export function supabaseRemote(sb: PosClient): Remote {
  const check = (error: { message: string } | null) => { if (error) throw new Error(error.message) }
  return {
    async upsert(table, rows) {
      if (!rows.length) return
      // Large menus go up in chunks.
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await sb.from(table).upsert(rows.slice(i, i + 500), { onConflict: 'id' })
        check(error)
      }
    },
    async select(table, match) {
      const { data, error } = await sb.from(table).select('*').match(match).limit(10000)
      check(error)
      return data ?? []
    },
    async rpc(fn, args) {
      const { error } = await sb.rpc(fn, args)
      check(error)
    },
  }
}

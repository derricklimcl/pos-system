import { useEffect, useRef, useState } from 'react'
import { getDb, update, useDb } from './store'
import { syncOutlet } from './cloud'
import { supabase, supabaseRemote } from './supabase'
import { runLezeki } from './lezeki'

/** Keeps one outlet in sync while it is open: every 30 seconds, when the internet comes back, and when another tablet changes a table. */
export function useCloudSync(merchantId: string) {
  const db = useDb()
  const linked = !!db.cloud.links[merchantId]
  const [busy, setBusy] = useState(false)
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const running = useRef(false)

  const run = async () => {
    const sb = supabase()
    if (!sb || running.current || !getDb().cloud.links[merchantId]) return
    running.current = true
    setBusy(true)
    try {
      const apply = await syncOutlet(supabaseRemote(sb), getDb(), merchantId)
      update(apply)
      await runLezeki(merchantId)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      update((d) => ({ ...d, cloud: { ...d.cloud, links: { ...d.cloud.links, [merchantId]: { ...d.cloud.links[merchantId], lastError: msg } } } }))
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!linked) return
    const sb = supabase()
    run()
    const timer = setInterval(run, 30_000)
    const on = () => { setOnline(true); run() }
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    const channel = sb?.channel(`orders-${merchantId}`)
      .on('postgres_changes', { event: '*', schema: 'pos', table: 'open_orders', filter: `merchant_id=eq.${merchantId}` }, () => run())
      .subscribe()
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      channel?.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked, merchantId])

  const link = db.cloud.links[merchantId]
  const pending = db.sales.filter((s) => s.merchantId === merchantId && !s.synced).length
  return { linked, busy, online, link, pending, syncNow: run }
}

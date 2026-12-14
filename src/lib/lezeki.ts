// Lezeki coins at the till (step 6 of the Lezeki Ecosystem plan).
// The POS never touches the wallet itself: it calls Lezeki's till functions with this tablet's cloud sign-in.
// Coins earned for a sale are sent as soon as possible and retried while offline; a voided sale tells Lezeki,
// which takes back the coins it earned and returns coins the customer paid with.
import type { Db, Payment, Sale } from './types'
import { getDb, update } from './store'
import { supabase } from './supabase'

const BASE = ((import.meta.env.VITE_LEZEKI_URL as string | undefined) ?? 'https://lezeki-wallet.vercel.app').replace(/\/$/, '')

/** 100 coins = RM1, so one coin is one sen. */
export const COIN_TYPE_ID = 'lezeki-coins'
export const coinsPayment = (coins: number, holdId: string): Payment =>
  ({ typeId: COIN_TYPE_ID, name: 'Lezeki coins', kind: 'other', rounding: false, amount: coins, reference: `lezeki:${holdId}` })

const holdOf = (p: Payment) => (p.typeId === COIN_TYPE_ID && p.reference?.startsWith('lezeki:') ? p.reference.slice(7) : null)
export const coinHolds = (payments: Payment[]) => payments.map(holdOf).filter((h): h is string => !!h)
const coinsPaid = (payments: Payment[]) => payments.filter((p) => p.typeId === COIN_TYPE_ID).reduce((s, p) => s + p.amount, 0)

/** The money part of a bill, in RM, that earns coins (coins spent do not earn coins). */
export const earningBill = (sale: Pick<Sale, 'total' | 'payments'>) => (Math.max(sale.total - coinsPaid(sale.payments), 0) / 100).toFixed(2)

export class LezekiError extends Error {
  /** true when trying again will not help (e.g. not a member); false for connection problems. */
  readonly permanent: boolean
  constructor(message: string, permanent: boolean) { super(message); this.permanent = permanent }
}

export type LezekiCall = (fn: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>

/** Calls one of Lezeki's till functions as this tablet. */
export const callLezeki: LezekiCall = async (fn, body) => {
  const sb = supabase()
  if (!sb) throw new LezekiError('This outlet is not online yet (Settings > Cloud).', true)
  const token = (await sb.auth.getSession()).data.session?.access_token
  if (!token) throw new LezekiError('Sign in to the cloud again (Settings > Cloud).', false)
  let res: Response
  try {
    res = await fetch(`${BASE}/api/pos/${fn}`, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body),
    })
  } catch {
    throw new LezekiError('No connection to Lezeki. Check the internet.', false)
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const permanent = res.status === 400 || res.status === 404
    throw new LezekiError(typeof json.error === 'string' ? json.error : 'Lezeki is not answering. Try again.', permanent)
  }
  return json
}

/** Sales of this outlet that still have to tell Lezeki something. */
export function lezekiToDo(db: Db, merchantId: string): { earn: Sale[]; void: Sale[] } {
  const mine = db.sales.filter((s) => s.merchantId === merchantId && s.lezeki && (s.kind ?? 'sale') === 'sale')
  return {
    earn: mine.filter((s) => s.status === 'completed' && !s.refundedBy && !s.lezeki!.earned && !s.lezeki!.error),
    // Voided, or refunded in full: take back the coins earned and return coins paid with.
    void: mine.filter((s) => (s.status === 'voided' || !!s.refundedBy) && !s.lezeki!.voided && (!!s.lezeki!.earned || coinHolds(s.payments).length > 0)),
  }
}

const setLezeki = (saleId: string, patch: Partial<NonNullable<Sale['lezeki']>>) => (d: Db): Db => ({
  ...d,
  sales: d.sales.map((s) => (s.id === saleId && s.lezeki ? { ...s, lezeki: { ...s.lezeki, ...patch }, synced: false } : s)),
})

/** Sends what is waiting. Returns one change to apply to the local data. */
export async function sendToLezeki(call: LezekiCall, db: Db, merchantId: string, staffName = 'till'): Promise<(d: Db) => Db> {
  const changes: ((d: Db) => Db)[] = []
  const todo = lezekiToDo(db, merchantId)
  for (const s of todo.earn) {
    if (Number(earningBill(s)) <= 0) { changes.push(setLezeki(s.id, { earned: '0' })); continue }
    try {
      const r = await call('earn', { posMerchantId: merchantId, staff: s.cashierName || staffName, saleId: s.id, member: s.lezeki!.member, billRinggit: earningBill(s) })
      changes.push(setLezeki(s.id, { earned: String(r.coins ?? '0'), name: String(r.name ?? s.lezeki!.name ?? '') }))
    } catch (e) {
      if (e instanceof LezekiError && e.permanent) changes.push(setLezeki(s.id, { error: e.message }))
      else break // offline: try again later
    }
  }
  for (const s of todo.void) {
    try {
      await call('void', { posMerchantId: merchantId, staff: s.voidedBy || staffName, saleId: s.id, holdIds: coinHolds(s.payments) })
      changes.push(setLezeki(s.id, { voided: true }))
    } catch (e) {
      if (e instanceof LezekiError && e.permanent) changes.push(setLezeki(s.id, { voided: true, error: e.message }))
      else break
    }
  }
  return (d) => changes.reduce((acc, f) => f(acc), d)
}

let running = false
/** Sends this outlet's waiting coins now (after a sale or void, and with every cloud sync). */
export async function runLezeki(merchantId: string) {
  if (running || !getDb().cloud.links[merchantId]) return
  running = true
  try {
    update(await sendToLezeki(callLezeki, getDb(), merchantId))
  } finally {
    running = false
  }
}

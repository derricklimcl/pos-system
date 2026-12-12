import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { getDb, update } from '../lib/store'
import type { Merchant } from '../lib/types'
import { downloadOutlet, listOutlets, uploadBusiness } from '../lib/cloud'
import { getCloudConfig, setCloudConfig, supabase, supabaseRemote } from '../lib/supabase'

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'brand'

/**
 * Connects this device to the cloud.
 * device: sign in and download an outlet (a new tablet). owner: sign in and upload a business that is on this device.
 */
export function CloudSetup({ mode, merchant, onDone }: { mode: 'device' | 'owner'; merchant?: Merchant; onDone: () => void }) {
  const [config, setConfig] = useState(getCloudConfig() ?? { url: '', anonKey: '' })
  const [hasConfig, setHasConfig] = useState(!!getCloudConfig())
  const [session, setSession] = useState<Session | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [outlets, setOutlets] = useState<{ merchant: Merchant; brandId: string }[] | null>(null)
  const [brandName, setBrandName] = useState(merchant?.name.split(' ')[0] ?? '')
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([])
  const [brandId, setBrandId] = useState('')
  useEffect(() => {
    if (!session || mode !== 'owner') return
    sb().from('brands').select('id, name').then(({ data }) => { setBrands(data ?? []); if (data?.[0]) setBrandId(data[0].id) })
  }, [session]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sb = hasConfig ? supabase() : null
    if (!sb) return
    sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [hasConfig])

  const guard = async (fn: () => Promise<void>) => {
    setError(''); setInfo(''); setBusy(true)
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  const sb = () => supabase()!

  const signIn = () => guard(async () => {
    const { error } = await sb().auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
  })
  const signUp = () => guard(async () => {
    const { data, error } = await sb().auth.signUp({ email: email.trim(), password })
    if (error) throw error
    if (!data.session) setInfo('Account created. Check your email to confirm it, then sign in.')
  })
  const loadOutlets = () => guard(async () => setOutlets(await listOutlets(supabaseRemote(sb()))))
  useEffect(() => { if (session && mode === 'device') loadOutlets() }, [session]) // eslint-disable-line react-hooks/exhaustive-deps

  const download = (m: Merchant) => guard(async () => {
    const { data } = await sb().from('members').select('role, merchant_id').eq('user_id', session!.user.id)
    const roles = (data ?? []).filter((r) => r.merchant_id === null || r.merchant_id === m.id).map((r) => r.role as string)
    const role = roles.includes('owner') ? 'owner' : roles.includes('manager') ? 'manager' : 'device'
    update(await downloadOutlet(supabaseRemote(sb()), m.id, role))
    onDone()
  })
  const upload = () => guard(async () => {
    const existing = brands.find((b) => b.id === brandId)
    // A new brand gets a short random ending so two businesses with the same name never clash.
    const id = existing ? existing.id : `${slug(brandName)}-${Math.random().toString(36).slice(2, 6)}`
    update(await uploadBusiness(supabaseRemote(sb()), getDb(), merchant!.id, id, existing ? existing.name : brandName.trim()))
    onDone()
  })

  return (
    <div className="center narrow">
      <h2>{mode === 'device' ? 'Set up this tablet from the cloud' : `Put ${merchant?.name} online`}</h2>
      {!hasConfig && (
        <>
          <p className="muted">Enter the cloud database address and public key. You find them in Supabase under Project Settings, API.</p>
          <label>Project URL<input value={config.url} placeholder="https://xxxx.supabase.co" onChange={(e) => setConfig({ ...config, url: e.target.value.trim() })} /></label>
          <label>Public (anon) key<input value={config.anonKey} onChange={(e) => setConfig({ ...config, anonKey: e.target.value.trim() })} /></label>
          <div className="modal-actions">
            <button className="secondary" onClick={onDone}>Cancel</button>
            <button className="primary" disabled={!config.url.startsWith('https://') || config.anonKey.length < 20}
              onClick={() => { setCloudConfig(config); setHasConfig(true) }}>Continue</button>
          </div>
        </>
      )}
      {hasConfig && !session && (
        <>
          <p className="muted">{mode === 'device' ? 'Sign in with the account for this outlet or its owner.' : 'Sign in, or create the owner account.'}</p>
          <label>Email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <div className="modal-actions">
            <button className="secondary" onClick={onDone}>Cancel</button>
            {mode === 'owner' && <button className="secondary" disabled={busy || !email || password.length < 8} onClick={signUp}>Create account</button>}
            <button className="primary" disabled={busy || !email || !password} onClick={signIn}>Sign in</button>
          </div>
          <button className="link small" onClick={() => setHasConfig(false)}>Change cloud address</button>
        </>
      )}
      {hasConfig && session && mode === 'device' && (
        <>
          <p className="muted">Signed in as {session.user.email}. Pick the outlet this tablet is for.</p>
          {outlets === null && <p className="muted">Loading outlets…</p>}
          {outlets?.length === 0 && <p>No outlets on this account yet. The owner puts an outlet online first from Settings, Cloud.</p>}
          <div className="merchant-list">
            {outlets?.map(({ merchant: m }) => (
              <button key={m.id} className="card merchant" disabled={busy} onClick={() => download(m)}>
                <strong>{m.name}</strong><span className="muted">{getDb().merchants.some((x) => x.id === m.id) ? 'On this tablet, will refresh' : 'Download'}</span>
              </button>
            ))}
          </div>
          <div className="modal-actions"><button className="secondary" onClick={onDone}>Cancel</button><button className="link" onClick={() => sb().auth.signOut()}>Sign out</button></div>
        </>
      )}
      {hasConfig && session && mode === 'owner' && (
        <>
          <p className="muted">Signed in as {session.user.email}.</p>
          {brands.length > 0 && (
            <label>Add to brand
              <select value={brandId} onChange={(e) => setBrandId(e.target.value)}>
                {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                <option value="">A new brand…</option>
              </select>
            </label>
          )}
          {!brandId && <label>Brand name (groups all your outlets, e.g. Jiak88)<input value={brandName} onChange={(e) => setBrandName(e.target.value)} /></label>}
          <p className="muted small">Uploads this outlet's menu, tables, staff and settings. Sales upload automatically from now on. Use the same brand name for every outlet so you see them together.</p>
          <div className="modal-actions">
            <button className="secondary" onClick={onDone}>Cancel</button>
            <button className="primary" disabled={busy || (!brandId && !brandName.trim())} onClick={upload}>{busy ? 'Uploading…' : 'Put online'}</button>
          </div>
        </>
      )}
      {busy && <p className="muted">Working…</p>}
      {info && <p className="notice">{info}</p>}
      {error && <div className="error">{error}</div>}
    </div>
  )
}

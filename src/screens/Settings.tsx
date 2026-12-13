import { useState } from 'react'
import { update, useDb } from '../lib/store'
import { catalogChange, pendingCount } from '../lib/cloud'
import { CloudSetup } from './CloudSetup'
import { supabase } from '../lib/supabase'
import type { Merchant, PaymentKind, Permission, PresetDiscount, Staff } from '../lib/types'
import { PERMISSIONS } from '../lib/types'
import { fmt, parseRM } from '../lib/money'
import { uid } from '../lib/id'
import { pinTaken } from '../lib/merchants'

export function Settings({ merchant }: { merchant: Merchant }) {
  const [f, setF] = useState(merchant)
  const [saved, setSaved] = useState(false)
  const [cloudSetup, setCloudSetup] = useState(false)
  const set = <K extends keyof Merchant>(k: K, v: Merchant[K]) => { setF({ ...f, [k]: v }); setSaved(false) }
  const valid = f.name.trim() && f.taxRate >= 0 && f.taxRate <= 100 && f.serviceCharge >= 0 && f.serviceCharge <= 100
  const save = () => {
    const clean = { ...f, voidReasons: f.voidReasons.map((s) => s.trim()).filter(Boolean), presetRemarks: f.presetRemarks.map((s) => s.trim()).filter(Boolean) }
    update(catalogChange(merchant.id, (d) => ({ ...d, merchants: d.merchants.map((m) => (m.id === f.id ? clean : m)) })))
    setSaved(true)
  }

  if (cloudSetup) return <CloudSetup mode="owner" merchant={merchant} onDone={() => setCloudSetup(false)} />

  return (
    <div className="page settings">
      <h2>Settings</h2>
      <div className="cols">
        <CloudCard merchant={merchant} onSetup={() => setCloudSetup(true)} />
        <div className="card">
          <h3>Business</h3>
          <label>Business name<input value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
          <label>Type of business
            <select value={f.businessType} onChange={(e) => set('businessType', e.target.value as Merchant['businessType'])}>
              <option value="retail">Retail shop</option><option value="fnb">Food & beverage</option><option value="services">Services</option>
            </select>
          </label>
          <label>Address (on receipts)<input value={f.address} onChange={(e) => set('address', e.target.value)} /></label>
          <label>Phone<input value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label>Receipt message<input value={f.receiptFooter} onChange={(e) => set('receiptFooter', e.target.value)} /></label>
          <label>Monthly sales target (RM, 0 = none)<input inputMode="decimal" value={(f.monthlyTarget / 100).toFixed(0)}
            onChange={(e) => set('monthlyTarget', (parseRM(e.target.value || '0') ?? 0))} /></label>
        </div>
        <div className="card">
          <h3>Tax and charges</h3>
          <label>SST registration number (leave empty if not registered)<input value={f.taxRegNo} onChange={(e) => set('taxRegNo', e.target.value)} /></label>
          <div className="two">
            <label>SST rate (%)<input inputMode="decimal" value={f.taxRate} onChange={(e) => set('taxRate', Number(e.target.value) || 0)} /></label>
            <label>Service charge (%)<input inputMode="decimal" value={f.serviceCharge} onChange={(e) => set('serviceCharge', Number(e.target.value) || 0)} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={f.taxInclusive} onChange={(e) => set('taxInclusive', e.target.checked)} /> Prices already include SST</label>
          <h3>Features</h3>
          <label className="check"><input type="checkbox" checked={f.features.tables} onChange={(e) => set('features', { ...f.features, tables: e.target.checked })} /> Dine-in and table numbers</label>
          <label className="check"><input type="checkbox" checked={f.features.stock} onChange={(e) => set('features', { ...f.features, stock: e.target.checked })} /> Stock tracking</label>
          <div className="modal-actions">
            {saved && <span className="muted">Saved.</span>}
            <button className="primary" disabled={!valid} onClick={save}>Save settings</button>
          </div>
        </div>
        <div className="card">
          <h3>Payment types</h3>
          {f.paymentTypes.map((t, i) => (
            <div key={t.id} className="pt-row">
              <label className="check"><input type="checkbox" checked={t.active} onChange={(e) => set('paymentTypes', f.paymentTypes.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /> {t.name}</label>
              <label className="check small"><input type="checkbox" checked={t.rounding} onChange={(e) => set('paymentTypes', f.paymentTypes.map((x, j) => (j === i ? { ...x, rounding: e.target.checked } : x)))} /> 5 sen rounding</label>
            </div>
          ))}
          <AddPaymentType onAdd={(name, kind) => set('paymentTypes', [...f.paymentTypes, { id: uid(), name, kind, rounding: kind === 'cash', active: true }])} />
          <h3>Preset discounts</h3>
          {f.discounts.map((d, i) => (
            <div key={d.id} className="pt-row">
              <label className="check"><input type="checkbox" checked={d.active} onChange={(e) => set('discounts', f.discounts.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))} /> {d.name}</label>
              <span className="muted small">{d.type === 'percent' ? `${d.value}%` : fmt(d.value)}{d.cap ? `, max ${fmt(d.cap)}` : ''}{d.categoryIds.length ? ', some categories' : ''}{d.from || d.to ? `, ${d.from ?? '…'} to ${d.to ?? '…'}` : ''}</span>
              <button className="link" onClick={() => set('discounts', f.discounts.filter((_, j) => j !== i))}>Remove</button>
            </div>
          ))}
          <AddDiscount onAdd={(d) => set('discounts', [...f.discounts, d])} />
          <h3>Void reasons (one per line)</h3>
          <textarea rows={4} value={f.voidReasons.join('\n')} onChange={(e) => set('voidReasons', e.target.value.split('\n'))} />
          <h3>Preset remarks for items (one per line)</h3>
          <textarea rows={4} value={f.presetRemarks.join('\n')} onChange={(e) => set('presetRemarks', e.target.value.split('\n'))} />
          <div className="modal-actions">
            {saved && <span className="muted">Saved.</span>}
            <button className="primary" disabled={!valid} onClick={save}>Save settings</button>
          </div>
        </div>
        <div className="card">
          <h3>Roles and permissions</h3>
          <div className="scroll">
            <table className="perm-table">
              <thead><tr><th>Can…</th>{f.roles.map((r) => <th key={r.id}>{r.name}</th>)}</tr></thead>
              <tbody>
                {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                  <tr key={p}>
                    <td>{PERMISSIONS[p]}</td>
                    {f.roles.map((r, i) => (
                      <td key={r.id}><input type="checkbox" aria-label={`${r.name}: ${PERMISSIONS[p]}`} disabled={r.id === 'owner'} checked={r.id === 'owner' || r.permissions.includes(p)}
                        onChange={(e) => set('roles', f.roles.map((x, j) => (j === i ? { ...x, permissions: e.target.checked ? [...x.permissions, p] : x.permissions.filter((y) => y !== p) } : x)))} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AddRole onAdd={(name) => set('roles', [...f.roles, { id: uid(), name, permissions: [] }])} />
          <p className="muted small">Every role can take orders and payments. Owners can always do everything. Save settings to apply.</p>
          <div className="modal-actions">
            {saved && <span className="muted">Saved.</span>}
            <button className="primary" disabled={!valid} onClick={save}>Save settings</button>
          </div>
        </div>
        <StaffCard merchant={merchant} />
      </div>
    </div>
  )
}

function StaffCard({ merchant }: { merchant: Merchant }) {
  const db = useDb()
  const staff = db.staff.filter((s) => s.merchantId === merchant.id && s.active !== false)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [role, setRole] = useState<string>(merchant.roles.find((r) => r.id === 'cashier')?.id ?? merchant.roles[0].id)
  const [error, setError] = useState('')
  const add = () => {
    if (!/^\d{4}$/.test(pin)) return setError('PIN must be 4 digits.')
    if (pinTaken(db, merchant.id, pin)) return setError('Someone already uses that PIN.')
    const s: Staff = { id: uid(), merchantId: merchant.id, name: name.trim(), pin, role }
    update(catalogChange(merchant.id, (d) => ({ ...d, staff: [...d.staff, s] })))
    setName(''); setPin(''); setError('')
  }
  const remove = (s: Staff) => {
    if (s.role === 'owner' && staff.filter((x) => x.role === 'owner').length === 1) return setError('Keep at least one owner.')
    update(catalogChange(merchant.id, (d) => ({ ...d, staff: d.staff.map((x) => (x.id === s.id ? { ...x, active: false } : x)) })))
  }
  return (
    <div className="card">
      <h3>Staff</h3>
      {staff.map((s) => (
        <div key={s.id} className="r-row"><span>{s.name} <span className="muted">· {merchant.roles.find((r) => r.id === s.role)?.name ?? s.role}</span></span><button className="link" onClick={() => remove(s)}>Remove</button></div>
      ))}
      <h3>Add staff</h3>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="two">
        <label>4-digit PIN<input inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {merchant.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
      </div>
      <p className="muted small">What each role can do is set under Roles and permissions.</p>
      {error && <div className="error">{error}</div>}
      <button className="primary" disabled={!name.trim()} onClick={add}>Add</button>
    </div>
  )
}

function AddPaymentType({ onAdd }: { onAdd: (name: string, kind: PaymentKind) => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<PaymentKind>('ewallet')
  return (
    <div className="inline-form">
      <input placeholder="New payment type, e.g. GrabPay" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={kind} onChange={(e) => setKind(e.target.value as PaymentKind)}>
        <option value="cash">Cash</option><option value="card">Card</option><option value="qr">QR</option>
        <option value="ewallet">E-wallet</option><option value="voucher">Voucher</option><option value="other">Other</option>
      </select>
      <button className="secondary" disabled={!name.trim()} onClick={() => { onAdd(name.trim(), kind); setName('') }}>Add</button>
    </div>
  )
}

function AddDiscount({ onAdd }: { onAdd: (d: PresetDiscount) => void }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<'percent' | 'amount'>('percent')
  const [value, setValue] = useState('')
  const [cap, setCap] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const v = type === 'percent' ? (parseFloat(value) > 0 && parseFloat(value) <= 100 ? parseFloat(value) : null) : parseRM(value)
  const c = cap ? parseRM(cap) : 0
  return (
    <div className="inline-form">
      <input placeholder="Name, e.g. Staff 20%" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={type} onChange={(e) => setType(e.target.value as 'percent' | 'amount')}><option value="percent">%</option><option value="amount">RM</option></select>
      <input placeholder={type === 'percent' ? '20' : '5.00'} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      <input placeholder="Max RM (optional)" inputMode="decimal" value={cap} onChange={(e) => setCap(e.target.value)} />
      <label className="inline-date">From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className="inline-date">To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <button className="secondary" disabled={!name.trim() || !v || c === null}
        onClick={() => { onAdd({ id: uid(), name: name.trim(), type, value: v!, cap: c ?? 0, categoryIds: [], active: true, from: from || undefined, to: to || undefined }); setName(''); setValue(''); setCap(''); setFrom(''); setTo('') }}>Add</button>
    </div>
  )
}

function AddRole({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState('')
  return (
    <div className="inline-form">
      <input placeholder="New role, e.g. Barista" value={name} onChange={(e) => setName(e.target.value)} />
      <button className="secondary" disabled={!name.trim()} onClick={() => { onAdd(name.trim()); setName('') }}>Add role</button>
    </div>
  )
}

function CloudCard({ merchant, onSetup }: { merchant: Merchant; onSetup: () => void }) {
  const db = useDb()
  const link = db.cloud.links[merchant.id]
  const [confirm, setConfirm] = useState(false)
  if (!link) {
    return (
      <div className="card">
        <h3>Cloud</h3>
        <p className="muted">This outlet only lives on this device. Put it online to back up sales, see every outlet from anywhere, and share tables between tablets.</p>
        <button className="primary" onClick={onSetup}>Put this outlet online</button>
      </div>
    )
  }
  const disconnect = async () => {
    update((d) => { const links = { ...d.cloud.links }; delete links[merchant.id]; return { ...d, cloud: { ...d.cloud, links } } })
    await supabase()?.auth.signOut()
  }
  return (
    <div className="card">
      <h3>Cloud</h3>
      <div className="r-row"><span>Status</span><span>{link.lastError ? 'Problem' : 'Connected'}</span></div>
      <div className="r-row"><span>Signed in as</span><span>{link.role === 'device' ? 'Outlet tablet' : link.role}</span></div>
      <div className="r-row"><span>Last sync</span><span>{link.lastSync ? new Date(link.lastSync).toLocaleString('en-MY') : 'Not yet'}</span></div>
      <div className="r-row"><span>Sales waiting to upload</span><span>{pendingCount(db, merchant.id)}</span></div>
      {link.lastError && <div className="error small">{/fetch|network/i.test(link.lastError) ? "Can't reach the internet. Sales are kept on this device and upload when it's back." : link.lastError}</div>}
      {link.role !== 'device' && <AccountForm />}
      <p className="muted small">{link.role === 'device' ? 'Menu and settings come from the cloud. Changes made here are not uploaded.' : 'Menu and settings changes upload with the next sync.'}</p>
      {!confirm && <button className="link" onClick={() => setConfirm(true)}>Disconnect this device</button>}
      {confirm && <button className="danger" onClick={disconnect}>Disconnect: sales stay on this device and in the cloud</button>}
    </div>
  )
}

/** Owners and managers can change the email and password they sign in to the cloud with. */
function AccountForm() {
  const [open, setOpen] = useState<'email' | 'password' | null>(null)
  const [value, setValue] = useState('')
  const [again, setAgain] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [current, setCurrent] = useState<string | null>(null)
  const show = async (which: 'email' | 'password') => {
    setOpen(which); setValue(''); setAgain(''); setMsg('')
    const { data } = (await supabase()?.auth.getUser()) ?? { data: { user: null } }
    setCurrent(data.user?.email ?? null)
  }
  const save = async () => {
    const sb = supabase(); if (!sb) return
    setBusy(true); setMsg('')
    const { error } = open === 'email' ? await sb.auth.updateUser({ email: value.trim() }) : await sb.auth.updateUser({ password: value })
    setBusy(false)
    if (error) return setMsg(error.message)
    setMsg(open === 'email'
      ? 'Check both your old and new inbox and click the confirmation links. The new email works once confirmed.'
      : 'Password changed. Use the new one next time you sign in.')
    setValue(''); setAgain('')
  }
  const valid = open === 'email' ? /^\S+@\S+\.\S+$/.test(value.trim()) : value.length >= 8 && value === again
  return (
    <div className="account">
      {!open && (
        <div className="inline-form">
          <button className="secondary" onClick={() => show('email')}>Change sign-in email</button>
          <button className="secondary" onClick={() => show('password')}>Change password</button>
        </div>
      )}
      {open && (
        <div>
          {current && <p className="muted small">Signed in as {current}</p>}
          {open === 'email'
            ? <label>New email<input type="email" autoComplete="email" value={value} onChange={(e) => setValue(e.target.value)} /></label>
            : <>
                <label>New password (8 or more characters)<input type="password" autoComplete="new-password" value={value} onChange={(e) => setValue(e.target.value)} /></label>
                <label>Type it again<input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></label>
              </>}
          {msg && <p className="small">{msg}</p>}
          <div className="inline-form">
            <button className="secondary" onClick={() => setOpen(null)}>Close</button>
            <button className="primary" disabled={busy || !valid} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      )}
    </div>
  )
}

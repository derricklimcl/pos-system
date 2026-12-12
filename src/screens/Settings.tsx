import { useState } from 'react'
import { update, useDb } from '../lib/store'
import type { Merchant, Staff, StaffRole } from '../lib/types'
import { uid } from '../lib/id'
import { pinTaken } from '../lib/merchants'

export function Settings({ merchant }: { merchant: Merchant }) {
  const [f, setF] = useState(merchant)
  const [saved, setSaved] = useState(false)
  const set = <K extends keyof Merchant>(k: K, v: Merchant[K]) => { setF({ ...f, [k]: v }); setSaved(false) }
  const valid = f.name.trim() && f.taxRate >= 0 && f.taxRate <= 100 && f.serviceCharge >= 0 && f.serviceCharge <= 100
  const save = () => { update((d) => ({ ...d, merchants: d.merchants.map((m) => (m.id === f.id ? f : m)) })); setSaved(true) }

  return (
    <div className="page settings">
      <h2>Settings</h2>
      <div className="cols">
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
        <StaffCard merchant={merchant} />
      </div>
    </div>
  )
}

function StaffCard({ merchant }: { merchant: Merchant }) {
  const db = useDb()
  const staff = db.staff.filter((s) => s.merchantId === merchant.id)
  const [name, setName] = useState('')
  const [pin, setPin] = useState('')
  const [role, setRole] = useState<StaffRole>('cashier')
  const [error, setError] = useState('')
  const add = () => {
    if (!/^\d{4}$/.test(pin)) return setError('PIN must be 4 digits.')
    if (pinTaken(db, merchant.id, pin)) return setError('Someone already uses that PIN.')
    const s: Staff = { id: uid(), merchantId: merchant.id, name: name.trim(), pin, role }
    update((d) => ({ ...d, staff: [...d.staff, s] }))
    setName(''); setPin(''); setError('')
  }
  const remove = (s: Staff) => {
    if (s.role === 'owner' && staff.filter((x) => x.role === 'owner').length === 1) return setError('Keep at least one owner.')
    update((d) => ({ ...d, staff: d.staff.filter((x) => x.id !== s.id) }))
  }
  return (
    <div className="card">
      <h3>Staff</h3>
      {staff.map((s) => (
        <div key={s.id} className="r-row"><span>{s.name} <span className="muted">· {s.role}</span></span><button className="link" onClick={() => remove(s)}>Remove</button></div>
      ))}
      <h3>Add staff</h3>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="two">
        <label>4-digit PIN<input inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>
        <label>Role
          <select value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
            <option value="cashier">Cashier</option><option value="manager">Manager</option><option value="owner">Owner</option>
          </select>
        </label>
      </div>
      <p className="muted small">Cashiers can sell and view sales. Managers and owners can also void sales, edit products and change settings.</p>
      {error && <div className="error">{error}</div>}
      <button className="primary" disabled={!name.trim()} onClick={add}>Add</button>
    </div>
  )
}

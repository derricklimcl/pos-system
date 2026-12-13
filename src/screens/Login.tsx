import { useState } from 'react'
import { useDb } from '../lib/store'
import type { BusinessType, Staff } from '../lib/types'
import { registerMerchant } from '../lib/merchants'
import { hashPin } from '../lib/cloud'
import { CloudSetup } from './CloudSetup'
import { update, loadDemo } from '../lib/store'
import { applyTemplate, TEMPLATES } from '../lib/templates'
import { useInstallPrompt } from '../lib/install'

const typeLabel = { fnb: 'Food & beverage', retail: 'Retail shop', services: 'Services' }

export function Login({ onLogin, onReset }: { onLogin: (s: Staff) => void; onReset: () => void }) {
  const db = useDb()
  const [merchantId, setMerchantId] = useState<string | null>(null)
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [registering, setRegistering] = useState(false)
  const [cloudSetup, setCloudSetup] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const merchant = db.merchants.find((m) => m.id === merchantId)
  const installer = useInstallPrompt()

  const press = (k: string) => {
    setError('')
    const next = k === 'del' ? pin.slice(0, -1) : (pin + k).slice(0, 4)
    setPin(next)
    if (next.length === 4) {
      const staff = db.staff.filter((x) => x.merchantId === merchantId && x.active !== false)
      const plain = staff.find((x) => x.pin && x.pin === next)
      if (plain) return onLogin(plain)
      // Staff downloaded from the cloud only have a hashed PIN.
      hashPin(merchantId!, next).then((h) => {
        const s = staff.find((x) => x.pinHash === h)
        if (s) onLogin(s)
        else { setError('Wrong PIN'); setPin('') }
      })
    }
  }

  if (cloudSetup) return <CloudSetup mode="device" onDone={() => setCloudSetup(false)} />
  if (registering) return <Register onDone={(s) => { setRegistering(false); if (s) onLogin(s) }} />

  if (!merchant) {
    const real = db.merchants.length > 0
    return (
      <div className="center">
        <h1>{real ? 'Choose your business' : 'Welcome'}</h1>
        <p className="muted">{real
          ? 'Tap your business, then enter your PIN.'
          : 'A point of sale for shops, cafes, restaurants and salons. Works on Android phones and tablets, even with no internet.'}</p>
        <div className="merchant-list">
          {db.merchants.map((m) => (
            <button key={m.id} className="card merchant" onClick={() => setMerchantId(m.id)}>
              <strong>{m.name}</strong>
              <span className="muted">{typeLabel[m.businessType]}</span>
            </button>
          ))}
          <button className={real ? 'card merchant add' : 'card merchant add primary-card'} onClick={() => setRegistering(true)}>
            <strong>+ Start a new business</strong>
            <span className="muted">Takes about a minute.</span>
          </button>
          <button className="card merchant add" onClick={() => setCloudSetup(true)}>
            <strong>Set up this phone or tablet from the cloud</strong>
            <span className="muted">For a business that is already online</span>
          </button>
          {!db.demo && (
            <button className="card merchant add" onClick={loadDemo}>
              <strong>Try the demo</strong>
              <span className="muted">Sample cafe and mini mart to play with</span>
            </button>
          )}
        </div>
        {installer.available && (
          <div className="card install-card">
            <span><strong>Install on this device</strong><br /><span className="muted small">Opens like an app from the home screen, full screen, even with no internet.</span></span>
            <button className="primary" onClick={installer.install}>Install</button>
          </div>
        )}
        {db.demo && <p className="muted small">Demo PINs: owner 1111, cashier 2222, waiter 3333.
          {' '}<button className="link" onClick={() => { if (confirmReset) { onReset(); setConfirmReset(false) } else setConfirmReset(true) }}>
            {confirmReset ? 'Tap again to clear all demo sales and changes' : 'Reset demo data'}</button></p>}
      </div>
    )
  }

  return (
    <div className="center">
      <h2>{merchant.name}</h2>
      <p className="muted">Enter your 4-digit PIN</p>
      <div className="pin-dots">{[0, 1, 2, 3].map((i) => <span key={i} className={i < pin.length ? 'dot on' : 'dot'} />)}</div>
      <div className="error">{error}</div>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
          k ? <button key={k} onClick={() => press(k)}>{k === 'del' ? '⌫' : k}</button> : <span key="x" />)}
      </div>
      <button className="link" onClick={() => { setMerchantId(null); setPin('') }}>Choose another business</button>
    </div>
  )
}

function Register({ onDone }: { onDone: (s: Staff | null) => void }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<BusinessType>('fnb')
  const [owner, setOwner] = useState('')
  const [pin, setPin] = useState('')
  const [starter, setStarter] = useState(true)
  const valid = name.trim() && /^\d{4}$/.test(pin)
  const submit = () => {
    let s: Staff | null = null
    update((d) => {
      const r = registerMerchant(d, name, type, owner, pin); s = r.owner
      return starter ? applyTemplate(r.db, r.owner.merchantId, type) : r.db
    })
    onDone(s)
  }
  const sample = TEMPLATES[type].categories.flatMap((c) => c.items.map((i) => i[0])).slice(0, 4).join(', ')
  return (
    <div className="center narrow">
      <h2>Start a new business</h2>
      <label>Business name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Type of business
        <select value={type} onChange={(e) => setType(e.target.value as BusinessType)}>
          <option value="fnb">Cafe, restaurant or food stall</option><option value="retail">Shop or mini mart</option><option value="services">Salon or other services</option>
        </select>
      </label>
      <label>Your name<input value={owner} onChange={(e) => setOwner(e.target.value)} /></label>
      <label>Choose a 4-digit owner PIN<input inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></label>
      <p className="muted small">You'll use this PIN to log in on this device. Add staff with their own PINs later in Settings.</p>
      <label className="check"><input type="checkbox" checked={starter} onChange={(e) => setStarter(e.target.checked)} />
        Start with a sample menu ({sample}…). Edit or delete it any time in Products.</label>
      <div className="modal-actions">
        <button className="secondary" onClick={() => onDone(null)}>Cancel</button>
        <button className="primary" disabled={!valid} onClick={submit}>Create and log in</button>
      </div>
    </div>
  )
}

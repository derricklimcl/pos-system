import { useState } from 'react'
import { Modal } from './Modal'
import { QrScanner } from './QrScanner'
import { callLezeki } from '../lib/lezeki'

interface Checked { code: string; title: string; summary: string; name: string; expiresAt: string }

/**
 * A customer's Lezeki voucher at the till: scan or type its code, check it, then use it (once).
 * Lezeki checks it is for this shop, unused, not expired, and in quiet hours if needed.
 * The cashier then gives the reward on the bill (adds the free item or the discount).
 */
export function LezekiVoucher({ merchantId, staff, onClose }: { merchantId: string; staff: string; onClose: () => void }) {
  const [code, setCode] = useState('')
  const [checked, setChecked] = useState<Checked | null>(null)
  const [used, setUsed] = useState<Checked | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState(false)

  const run = async (fn: 'voucher-check' | 'voucher-use', c: string) => {
    setError(''); setBusy(true)
    try {
      const r = (await callLezeki(fn, { posMerchantId: merchantId, staff, code: c })) as unknown as Checked
      if (fn === 'voucher-check') setChecked(r)
      else { setUsed(r); setChecked(null) }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Lezeki voucher" onClose={onClose}>
      {used ? (
        <>
          <div className="notice">Voucher used: <strong>{used.title}</strong> for {used.name}.</div>
          <p className="muted small">Now give the reward on the bill: add the free item, or a discount on the item or bill.</p>
          <div className="modal-actions"><button className="primary" onClick={onClose}>Done</button></div>
        </>
      ) : checked ? (
        <>
          <p className="muted small">{checked.name}&apos;s voucher</p>
          <h3 style={{ margin: '4px 0' }}>{checked.title}</h3>
          <p>{checked.summary}</p>
          <p className="muted small">Valid until {new Date(checked.expiresAt).toLocaleDateString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' })}. Using it marks it as used; it cannot be used again.</p>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="secondary" onClick={() => setChecked(null)}>Back</button>
            <button className="primary" disabled={busy} onClick={() => run('voucher-use', checked.code)}>Use voucher</button>
          </div>
        </>
      ) : (
        <>
          <label>Voucher code (8 letters)
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. KX7P M2QA" autoCapitalize="characters"
              onKeyDown={(e) => e.key === 'Enter' && code.trim() && run('voucher-check', code)} />
          </label>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="secondary" onClick={() => setScanning(true)}>Scan</button>
            <button className="primary" disabled={busy || !code.trim()} onClick={() => run('voucher-check', code)}>Check</button>
          </div>
        </>
      )}
      {scanning && (
        <QrScanner title="Scan voucher" onClose={() => setScanning(false)}
          onResult={(t) => { setScanning(false); setCode(t); void run('voucher-check', t) }} />
      )}
    </Modal>
  )
}

import { useState } from 'react'
import { update, useDb } from '../lib/store'
import type { Merchant, Staff, Till } from '../lib/types'
import { fmt, parseRM } from '../lib/money'
import { addPayInOut, closeTill, openTillFor, SaleError, tillSummary } from '../lib/sales'
import { Modal } from '../components/Modal'

export function TillScreen({ merchant, user }: { merchant: Merchant; user: Staff }) {
  const db = useDb()
  const till = openTillFor(db, merchant.id)
  const [dialog, setDialog] = useState<'in' | 'out' | 'close' | null>(null)
  const [closed, setClosed] = useState<Till | null>(null)
  const history = db.tills.filter((t) => t.merchantId === merchant.id && t.closedAt).slice(-10).reverse()

  return (
    <div className="page">
      <div className="page-head"><h2>Till</h2></div>
      {!till && <p className="muted">The till is closed. Open it from the Sell screen to start selling.</p>}
      {till && <TillCard till={till} />}
      {till && (
        <div className="modal-actions start">
          <button className="secondary" onClick={() => setDialog('in')}>Pay in</button>
          <button className="secondary" onClick={() => setDialog('out')}>Pay out</button>
          <button className="primary" onClick={() => setDialog('close')}>Close till</button>
        </div>
      )}
      {history.length > 0 && (
        <>
          <h3>Closed tills</h3>
          <table className="table">
            <thead><tr><th>Opened</th><th>Closed</th><th>By</th><th className="num">Expected cash</th><th className="num">Counted</th><th className="num">Difference</th></tr></thead>
            <tbody>
              {history.map((t) => {
                const diff = (t.countedCash ?? 0) - (t.expectedCash ?? 0)
                return (
                  <tr key={t.id} onClick={() => setClosed(t)}>
                    <td>{new Date(t.openedAt).toLocaleString('en-MY')}</td>
                    <td>{new Date(t.closedAt!).toLocaleString('en-MY')}</td>
                    <td>{t.closedBy}</td>
                    <td className="num">{fmt(t.expectedCash ?? 0)}</td>
                    <td className="num">{fmt(t.countedCash ?? 0)}</td>
                    <td className="num"><span className={diff ? 'badge red' : 'badge'}>{diff > 0 ? '+' : ''}{fmt(diff)}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>
      )}
      {till && (dialog === 'in' || dialog === 'out') && <PayInOutDialog type={dialog} onClose={() => setDialog(null)}
        onSave={(amt, reason) => update((d) => addPayInOut(d, till.id, dialog, amt, reason, user))} />}
      {till && dialog === 'close' && <CloseDialog till={till} onClose={() => setDialog(null)}
        onSave={(counted) => { update((d) => closeTill(d, till.id, counted, user)); setDialog(null); setClosed(null) }} />}
      {closed && <Modal title="Closed till" onClose={() => setClosed(null)}><TillCard till={closed} /></Modal>}
    </div>
  )
}

function TillCard({ till }: { till: Till }) {
  const db = useDb()
  const s = tillSummary(db, till)
  return (
    <div className="cols">
      <div className="card">
        <h3>Cash in drawer</h3>
        <div className="r-row"><span>Opened {new Date(till.openedAt).toLocaleString('en-MY')} by {till.openedBy}</span></div>
        <div className="r-row"><span>Opening float</span><span>{fmt(s.float)}</span></div>
        <div className="r-row"><span>Cash sales (after change)</span><span>{fmt(s.cashSales)}</span></div>
        <div className="r-row"><span>Pay in</span><span>{fmt(s.payIn)}</span></div>
        <div className="r-row"><span>Pay out</span><span>-{fmt(s.payOut)}</span></div>
        <div className="r-row bold"><span>Expected cash</span><span>{fmt(s.expectedCash)}</span></div>
        {till.closedAt && <>
          <div className="r-row bold"><span>Counted</span><span>{fmt(till.countedCash ?? 0)}</span></div>
          <div className="r-row"><span>Difference</span><span>{fmt((till.countedCash ?? 0) - (till.expectedCash ?? 0))}</span></div>
        </>}
      </div>
      <div className="card">
        <h3>Sales this shift</h3>
        <div className="r-row"><span>Bills</span><span>{s.count}</span></div>
        <div className="r-row bold"><span>Net sales</span><span>{fmt(s.net)}</span></div>
        {Object.entries(s.byMethod).map(([k, v]) => <div key={k} className="r-row"><span>{k}</span><span>{fmt(v)}</span></div>)}
        {till.payInOut.length > 0 && <h3>Pay in / out</h3>}
        {till.payInOut.map((p, i) => (
          <div key={i} className="r-row"><span>{p.type === 'in' ? 'In' : 'Out'}: {p.reason} <span className="muted small">({p.by})</span></span><span>{p.type === 'out' ? '-' : ''}{fmt(p.amount)}</span></div>
        ))}
      </div>
    </div>
  )
}

function PayInOutDialog({ type, onSave, onClose }: { type: 'in' | 'out'; onSave: (amt: number, reason: string) => void; onClose: () => void }) {
  const [amt, setAmt] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const a = parseRM(amt)
  const save = () => {
    try { onSave(a ?? 0, reason.trim()); onClose() } catch (e) { if (e instanceof SaleError) setError(e.message); else throw e }
  }
  return (
    <Modal title={type === 'in' ? 'Pay in (cash put into the drawer)' : 'Pay out (cash taken from the drawer)'} onClose={onClose}>
      <label>Amount (RM)<input autoFocus inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label>
      <label>Reason<input value={reason} placeholder={type === 'out' ? 'e.g. Paid ice supplier' : 'e.g. Change top-up'} onChange={(e) => setReason(e.target.value)} /></label>
      {error && <div className="error">{error}</div>}
      <div className="modal-actions"><button className="primary" disabled={!a || !reason.trim()} onClick={save}>Save</button></div>
    </Modal>
  )
}

const NOTES = [10000, 5000, 2000, 1000, 500, 100, 50, 20, 10, 5]

function CloseDialog({ till, onSave, onClose }: { till: Till; onSave: (counted: number) => void; onClose: () => void }) {
  const db = useDb()
  const expected = tillSummary(db, till).expectedCash
  const [counts, setCounts] = useState<Record<number, string>>({})
  const counted = NOTES.reduce((s, n) => s + n * (parseInt(counts[n] || '0', 10) || 0), 0)
  const diff = counted - expected
  return (
    <Modal title="Close till: count the cash" onClose={onClose} wide>
      <div className="denoms">
        {NOTES.map((n) => (
          <label key={n} className="denom">
            <span>{n >= 100 ? `RM ${n / 100}` : `${n} sen`}</span>
            <input inputMode="numeric" value={counts[n] ?? ''} placeholder="0" onChange={(e) => setCounts({ ...counts, [n]: e.target.value.replace(/\D/g, '') })} />
          </label>
        ))}
      </div>
      <div className="sums">
        <div className="r-row"><span>Counted</span><span>{fmt(counted)}</span></div>
        <div className="r-row"><span>Expected</span><span>{fmt(expected)}</span></div>
        <div className={diff === 0 ? 'r-row total' : 'r-row total bad'}><span>{diff === 0 ? 'Balanced' : diff > 0 ? 'Over' : 'Short'}</span><span>{fmt(diff)}</span></div>
      </div>
      <div className="modal-actions">
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary" onClick={() => onSave(counted)}>Close till</button>
      </div>
    </Modal>
  )
}

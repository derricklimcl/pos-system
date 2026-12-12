import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fmt } from '../lib/money'
import { localDate } from '../lib/sales'

interface Row { merchant_id: string; merchant_name: string; day: string; bills: number; pax: number; net: number; refunds: number }

/** Owner view across every outlet in the brand, from the cloud. */
export function Outlets() {
  const today = localDate(new Date().toISOString())
  const [date, setDate] = useState(today)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const sb = supabase()
    if (!sb) return
    setRows(null); setError('')
    const monthStart = date.slice(0, 8) + '01'
    sb.from('daily_outlet_sales').select('*').gte('day', monthStart).lte('day', date)
      .then(({ data, error }) => { if (error) setError(error.message); else setRows((data ?? []) as Row[]) })
  }, [date])

  const outlets = [...new Map((rows ?? []).map((r) => [r.merchant_id, r.merchant_name])).entries()]
  const pick = (id: string, f: (r: Row) => boolean) => (rows ?? []).filter((r) => r.merchant_id === id && f(r))
  const sum = (rs: Row[], k: 'net' | 'bills' | 'pax' | 'refunds') => rs.reduce((a, r) => a + Number(r[k]), 0)

  return (
    <div className="page">
      <div className="page-head">
        <h2>All outlets</h2>
        <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </div>
      {error && <div className="error">{error}</div>}
      {rows === null && !error && <p className="muted">Loading from the cloud…</p>}
      {rows && !outlets.length && <p className="muted">No uploaded sales this month yet.</p>}
      {outlets.length > 0 && (
        <table className="table">
          <thead><tr><th>Outlet</th><th className="num">Bills</th><th className="num">Pax</th><th className="num">Net sales</th><th className="num">Per bill</th><th className="num">Month to date</th></tr></thead>
          <tbody>
            {outlets.map(([id, name]) => {
              const day = pick(id, (r) => r.day === date)
              const bills = sum(day, 'bills'), net = sum(day, 'net')
              return (
                <tr key={id}>
                  <td>{name}</td>
                  <td className="num">{bills}</td>
                  <td className="num">{sum(day, 'pax')}</td>
                  <td className="num">{fmt(net)}</td>
                  <td className="num">{bills ? fmt(Math.round(net / bills)) : '-'}</td>
                  <td className="num">{fmt(sum(pick(id, () => true), 'net'))}</td>
                </tr>
              )
            })}
            <tr className="bold">
              <td>All outlets</td>
              <td className="num">{sum((rows ?? []).filter((r) => r.day === date), 'bills')}</td>
              <td className="num">{sum((rows ?? []).filter((r) => r.day === date), 'pax')}</td>
              <td className="num">{fmt(sum((rows ?? []).filter((r) => r.day === date), 'net'))}</td>
              <td />
              <td className="num">{fmt(sum(rows ?? [], 'net'))}</td>
            </tr>
          </tbody>
        </table>
      )}
      <p className="muted small">Shows sales that tills have uploaded. A till that is offline uploads when it reconnects.</p>
    </div>
  )
}

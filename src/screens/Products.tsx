import { useMemo, useState } from 'react'
import { update, useDb } from '../lib/store'
import { catalogChange } from '../lib/cloud'
import type { Merchant, Product } from '../lib/types'
import { fmt, parseRM } from '../lib/money'
import { uid } from '../lib/id'
import { Modal } from '../components/Modal'

const COLORS = ['#b45309', '#15803d', '#7c3aed', '#0369a1', '#be123c', '#0f766e', '#a16207', '#4338ca']

export function Products({ merchant }: { merchant: Merchant }) {
  const db = useDb()
  const products = useMemo(() => db.products.filter((p) => p.merchantId === merchant.id), [db.products, merchant.id])
  const categories = useMemo(() => db.categories.filter((c) => c.merchantId === merchant.id), [db.categories, merchant.id])
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [receiving, setReceiving] = useState<Product | null>(null)
  const [newCat, setNewCat] = useState('')
  const [q, setQ] = useState('')
  const shown = products.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()) || p.barcode.includes(q))

  const addCategory = () => {
    const name = newCat.trim()
    if (!name) return
    update(catalogChange(merchant.id, (d) => ({ ...d, categories: [...d.categories, { id: uid(), merchantId: merchant.id, name, color: COLORS[categories.length % COLORS.length] }] })))
    setNewCat('')
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>Products</h2>
        <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="primary" onClick={() => setEditing('new')}>Add product</button>
      </div>
      <div className="chips">
        {categories.map((c) => <span key={c.id} className="chip static" style={{ borderColor: c.color }}>{c.name}</span>)}
        <input className="inline" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addCategory()} />
        <button className="secondary" disabled={!newCat.trim()} onClick={addCategory}>Add category</button>
      </div>
      <table className="table">
        <thead><tr><th>Name</th><th>Category</th><th>SKU</th><th>Barcode</th><th className="num">Price</th><th className="num">Cost</th>{merchant.features.stock && <th className="num">Stock</th>}<th /></tr></thead>
        <tbody>
          {shown.map((p) => (
            <tr key={p.id} className={p.active ? '' : 'voided'}>
              <td onClick={() => setEditing(p)}>{p.name}{!p.active && <span className="badge"> Hidden</span>}</td>
              <td>{categories.find((c) => c.id === p.categoryId)?.name ?? '-'}</td>
              <td>{p.sku}</td>
              <td>{p.barcode || '-'}</td>
              <td className="num">{fmt(p.price)}</td>
              <td className="num">{p.cost ? fmt(p.cost) : '-'}</td>
              {merchant.features.stock && <td className="num">{p.trackStock ? <span className={p.stock <= p.lowStockAt ? 'badge red' : ''}>{p.stock}</span> : <span className="muted">not tracked</span>}</td>}
              <td className="actions">
                <button className="link" onClick={() => setEditing(p)}>Edit</button>
                {merchant.features.stock && p.trackStock && <button className="link" onClick={() => setReceiving(p)}>Stock</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {editing && <ProductEditor merchant={merchant} product={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {receiving && <StockDialog product={receiving} onClose={() => setReceiving(null)} />}
    </div>
  )
}

function ProductEditor({ merchant, product, onClose }: { merchant: Merchant; product: Product | null; onClose: () => void }) {
  const db = useDb()
  const categories = db.categories.filter((c) => c.merchantId === merchant.id)
  const groups = db.modifierGroups.filter((g) => g.merchantId === merchant.id)
  const [f, setF] = useState({
    name: product?.name ?? '',
    categoryId: product?.categoryId ?? categories[0]?.id ?? '',
    sku: product?.sku ?? '',
    barcode: product?.barcode ?? '',
    price: product ? (product.price / 100).toFixed(2) : '',
    cost: product?.cost ? (product.cost / 100).toFixed(2) : '',
    trackStock: product?.trackStock ?? merchant.businessType === 'retail',
    stock: String(product?.stock ?? 0),
    lowStockAt: String(product?.lowStockAt ?? 5),
    active: product?.active ?? true,
    modifierGroupIds: product?.modifierGroupIds ?? [],
  })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value })
  const price = parseRM(f.price)
  const cost = f.cost ? parseRM(f.cost) : 0
  const dupBarcode = f.barcode && db.products.some((p) => p.merchantId === merchant.id && p.barcode === f.barcode && p.id !== product?.id)
  const valid = f.name.trim() && price !== null && cost !== null && !dupBarcode

  const save = () => {
    const p: Product = {
      id: product?.id ?? uid(), merchantId: merchant.id, categoryId: f.categoryId || null,
      name: f.name.trim(), sku: f.sku.trim() || `SKU${Date.now().toString().slice(-6)}`, barcode: f.barcode.trim(),
      price: price!, cost: cost!, trackStock: f.trackStock, stock: parseInt(f.stock, 10) || 0,
      lowStockAt: parseInt(f.lowStockAt, 10) || 0, active: f.active, modifierGroupIds: f.modifierGroupIds,
    }
    update(catalogChange(merchant.id, (d) => ({ ...d, products: product ? d.products.map((x) => (x.id === p.id ? p : x)) : [...d.products, p] })))
    onClose()
  }

  return (
    <Modal title={product ? 'Edit product' : 'Add product'} onClose={onClose}>
      <label>Name<input autoFocus value={f.name} onChange={set('name')} /></label>
      <label>Category
        <select value={f.categoryId} onChange={set('categoryId')}>
          <option value="">None</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="two">
        <label>Price (RM)<input inputMode="decimal" value={f.price} onChange={set('price')} /></label>
        <label>Cost (RM, optional)<input inputMode="decimal" value={f.cost} onChange={set('cost')} /></label>
      </div>
      <div className="two">
        <label>SKU<input value={f.sku} onChange={set('sku')} placeholder="auto" /></label>
        <label>Barcode<input value={f.barcode} onChange={set('barcode')} placeholder="scan or type" /></label>
      </div>
      {dupBarcode && <div className="error">Another product already uses this barcode.</div>}
      {merchant.features.stock && (
        <>
          <label className="check"><input type="checkbox" checked={f.trackStock} onChange={set('trackStock')} /> Track stock for this item</label>
          {f.trackStock && (
            <div className="two">
              <label>{product ? 'Stock now' : 'Opening stock'}<input inputMode="numeric" value={f.stock} onChange={set('stock')} /></label>
              <label>Warn when at or below<input inputMode="numeric" value={f.lowStockAt} onChange={set('lowStockAt')} /></label>
            </div>
          )}
        </>
      )}
      {groups.length > 0 && (
        <div>
          <div className="mod-title">Modifiers offered with this item</div>
          <div className="mod-opts">
            {groups.map((g) => {
              const on = f.modifierGroupIds.includes(g.id)
              return <button key={g.id} className={on ? 'opt on' : 'opt'}
                onClick={() => setF({ ...f, modifierGroupIds: on ? f.modifierGroupIds.filter((x) => x !== g.id) : [...f.modifierGroupIds, g.id] })}>{g.name}</button>
            })}
          </div>
        </div>
      )}
      <label className="check"><input type="checkbox" checked={f.active} onChange={set('active')} /> Show on the sell screen</label>
      <div className="modal-actions">
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!valid} onClick={save}>Save</button>
      </div>
    </Modal>
  )
}

function StockDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const [mode, setMode] = useState<'receive' | 'count'>('receive')
  const [n, setN] = useState('')
  const v = parseInt(n, 10)
  const valid = Number.isFinite(v) && v >= 0 && (mode === 'count' || v > 0)
  const next = mode === 'receive' ? product.stock + (v || 0) : v
  const save = () => {
    update(catalogChange(product.merchantId, (d) => ({ ...d, products: d.products.map((p) => (p.id === product.id ? { ...p, stock: next } : p)) })))
    onClose()
  }
  return (
    <Modal title={`Stock: ${product.name}`} onClose={onClose}>
      <p>Now: <strong>{product.stock}</strong></p>
      <div className="segs">
        <button className={mode === 'receive' ? 'seg active' : 'seg'} onClick={() => setMode('receive')}>Received a delivery</button>
        <button className={mode === 'count' ? 'seg active' : 'seg'} onClick={() => setMode('count')}>Stock count</button>
      </div>
      <label>{mode === 'receive' ? 'Quantity received' : 'Counted on the shelf'}<input autoFocus inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} /></label>
      {valid && <p className="muted">Stock becomes {next}.</p>}
      <div className="modal-actions">
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!valid} onClick={save}>Save</button>
      </div>
    </Modal>
  )
}

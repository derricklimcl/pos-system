import type { Money } from './types'

export const fmt = (sen: Money) =>
  (sen < 0 ? '-' : '') + 'RM ' + (Math.abs(sen) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/** "12.5" -> 1250. Returns null for anything that is not a valid amount. */
export const parseRM = (text: string): Money | null => {
  const t = text.trim().replace(/^RM\s*/i, '')
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}

/** Malaysian cash rounding: totals paid in cash round to the nearest 5 sen. */
export const roundTo5 = (sen: Money) => Math.round(sen / 5) * 5

// Pure meal arithmetic, shared by the API and the web app (src/lib/meals.js).
// Everything is summed at full precision; rounding happens only for display.

export const NUTRIENTS = ['kcal', 'protein', 'carbs', 'fat', 'fibre']

export const SLOTS = [
  { key: 'breakfast', label: 'Breakfast', type: 'breakfast' },
  { key: 'snack1', label: 'Morning snack', type: 'snack' },
  { key: 'lunch', label: 'Lunch', type: 'lunch' },
  { key: 'snack2', label: 'Afternoon snack', type: 'snack' },
  { key: 'dinner', label: 'Dinner', type: 'dinner' },
]
export const slotMeta = (key) => SLOTS.find((s) => s.key === key)

/** Round halves up. The nudge absorbs float noise such as 759.4999999999. */
export const roundHalfUp = (value, dp = 0) => {
  const f = 10 ** dp
  return Math.floor(value * f + 0.5 + 1e-6) / f
}

/** One item's nutrient, or null when the food doesn't record it. */
export function nutrientOf(item, nutrient) {
  if (item[nutrient] == null || !(item.ref_qty > 0)) return null
  return (item.qty / item.ref_qty) * item[nutrient]
}

/** Totals plus `unknown`: the nutrients that at least one item is missing. */
export function sumItems(items) {
  const out = { unknown: [] }
  for (const n of NUTRIENTS) {
    const values = items.filter((i) => i.qty > 0).map((i) => nutrientOf(i, n))
    if (values.some((v) => v == null)) out.unknown.push(n)
    const known = values.filter((v) => v != null)
    out[n] = values.length && !known.length ? null : known.reduce((a, b) => a + b, 0)
  }
  return out
}

export function addTotals(...totals) {
  const out = { unknown: [...new Set(totals.flatMap((t) => t.unknown || []))] }
  for (const n of NUTRIENTS) out[n] = totals.reduce((a, t) => a + (t[n] || 0), 0)
  return out
}

/** What's left of a planned meal after some of it was eaten, matched by item key. */
export function remainingItems(planned, logs) {
  const eaten = {}
  for (const log of logs) for (const i of log.items) eaten[i.key] = (eaten[i.key] || 0) + i.qty
  return planned
    .map((i) => ({ ...i, qty: Math.max(0, i.qty - (eaten[i.key] || 0)) }))
    .filter((i) => i.qty > 1e-9)
}

/** Grams of oil hidden inside items such as a family pot (not the oil row itself). */
export const hiddenOil = (items) =>
  items.reduce((a, i) => a + (i.is_oil || !i.oil ? 0 : (i.qty / i.ref_qty) * i.oil), 0)
export const separateOil = (items) => items.reduce((a, i) => a + (i.is_oil ? i.qty : 0), 0)
/** A dish that already has oil next to a separate oil allowance needs an answer from you. */
export const needsOilAnswer = (items) =>
  hiddenOil(items) > 0 && separateOil(items) > 0 && !items.some((i) => i.is_oil && i.oil_ok)

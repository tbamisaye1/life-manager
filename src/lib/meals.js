import { addDays, format, parseISO } from 'date-fns'
import { nanoid } from 'nanoid'
import { nutrientOf, roundHalfUp, sumItems } from '../../server/lib/mealMath'

// The arithmetic is the API's own file, so the screen and the saved log can't disagree.
export * from '../../server/lib/mealMath'

export const newKey = () => nanoid(10)
export const dayKey = (d = new Date()) => format(d, 'yyyy-MM-dd')
export const shiftDay = (key, n) => dayKey(addDays(parseISO(key), n))
export const mondayOf = (key) => shiftDay(key, -((parseISO(key).getDay() + 6) % 7))
export const dayLabel = (key, pattern = 'EEE d MMM') => format(parseISO(key), pattern)

export const kcalText = (v) => (v == null ? 'kcal unknown' : `${roundHalfUp(v).toLocaleString('en-GB')} kcal`)
export const gramText = (v) => (v == null ? 'unknown' : `${roundHalfUp(v, 1).toFixed(1)} g`)
export const proteinText = (v) => (v == null ? 'protein unknown' : `${gramText(v)} protein`)
/** A total that's missing some food's value is a minimum, and says so. */
export const atLeast = (totals, n) => (totals.unknown?.includes(n) && totals[n] != null ? 'at least ' : '')

export const cleanNumber = (n) => String(Number(Number(n).toFixed(2)))
export const unitText = (item, qty = item.qty) =>
  item.unit === 'each' ? (item.unit_label ? `${item.unit_label}${qty === 1 ? '' : 's'}` : '') : item.unit
export const qtyText = (item) => `${cleanNumber(item.qty)}${unitText(item) ? ` ${unitText(item)}` : ''}`

/** "165 kcal · 31.0 g protein per 100 g". Pots are stored whole, so show a usable amount. */
export function foodLine(f) {
  const qty = f.pot ? (f.unit === 'each' ? 1 : 100) : f.ref_qty
  const i = { ...f, qty }
  const protein = nutrientOf(i, 'protein')
  return `${kcalText(nutrientOf(i, 'kcal'))} · ${protein == null ? 'protein unknown' : `${gramText(protein)} protein`} per ${qtyText(i)}`
}

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)
const SIDES = new Set(['peas-corn', 'carrots', 'cob'])
const isSide = (i) => i.is_oil || SIDES.has(i.food_id)

/** "150 g cooked chicken breast · 200 g cooked white rice + sides" */
export function portionSummary(items) {
  const eaten = items.filter((i) => i.qty > 0)
  const main = eaten.filter((i) => !isSide(i))
  const text = (main.length ? main : eaten).map((i) =>
    i.unit === 'each' ? `${cleanNumber(i.qty)} ${lower(i.name)}` : `${qtyText(i)} ${/^(cooked|dry|drained)/.test(i.state) ? `${i.state.match(/^\w+/)[0]} ` : ''}${lower(i.name)}`)
  return text.join(' · ') + (main.length && eaten.some((i) => SIDES.has(i.food_id)) ? ' + sides' : '')
}

/** Tap sizes that make sense for this food. */
export function stepsFor(item, base) {
  if (item.unit === 'each') return [0.5, 1]
  if (item.unit === 'ml') return [50, 100]
  return (base || item.qty) <= 30 ? [1, 5] : [10, 25]
}

export function itemFromFood(food, qty) {
  const start = qty ?? (food.unit === 'each' ? 1 : food.is_oil ? 5 : food.measures[0]?.qty || (food.unit === 'ml' ? 200 : 100))
  const { id, pot, ...rest } = food
  return { ...rest, food_id: id, is_pot: Boolean(pot), key: newKey(), qty: start, base: start }
}
/** Only what the API needs: ids and amounts, or the whole thing for a one-off item. */
export const toStored = (items) => items.map((i) => (i.food_id
  ? { key: i.key, food_id: i.food_id, qty: i.qty, ...(i.oil_ok ? { oil_ok: true } : {}) }
  : { key: i.key, name: i.name, state: i.state, unit: i.unit, unit_label: i.unit_label, qty: i.qty, ref_qty: i.ref_qty, kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat, fibre: i.fibre, source: i.source }))
export const withBase = (items) => items.map((i) => ({ ...i, base: i.base ?? i.qty }))
export const sameItems = (a, b) => JSON.stringify(toStored(a)) === JSON.stringify(toStored(b))
export const itemsValid = (items) => items.every((i) => i.qty != null && i.qty >= 0) && items.some((i) => i.qty > 0)

export const missingFoods = (items) => items.filter((i) => i.on_hand != null && i.on_hand < i.qty)
export const allOnHand = (items) => items.length > 0 && items.every((i) => i.on_hand != null && i.on_hand >= i.qty)

/** Every way to fill a slot: each recipe, then each of its versions. */
export function mealOptions(recipes) {
  return recipes.flatMap((r) => [
    { ...r, id: r.id, variant_id: null, title: r.name },
    ...r.variants.map((v) => ({ ...r, variant_id: v.id, title: `${r.name}: ${lower(v.name)}`, items: v.items, steps: v.steps })),
  ]).map((o) => ({ ...o, uid: `${o.id}:${o.variant_id || ''}`, totals: sumItems(o.items), minutes: (o.prep_min || 0) + (o.cook_min || 0) }))
}

const ENDS = { breakfast: 11, snack1: 12, lunch: 16, snack2: 17.5, dinner: 24 }
/** The meal to put first: after a finished workout that's lunch, otherwise go by the clock. */
export function nextSlot(day, isToday, now = new Date()) {
  const open = day.slots.filter((s) => ['planned', 'partial'].includes(s.status))
  if (!isToday || !open.length) return open[0] || null
  const hour = now.getHours() + now.getMinutes() / 60
  const lunch = open.find((s) => s.slot === 'lunch')
  if (lunch && hour >= 10 && hour < 17 && day.gym.some((g) => g.completed)) return lunch
  return open.find((s) => ENDS[s.slot] > hour) || open.at(-1)
}

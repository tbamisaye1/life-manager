import { db } from '../db/index.js'
import { now } from './helpers.js'
import { NUTRIENTS, SLOTS, sumItems } from './mealMath.js'
import { STARTER_FOODS, STARTER_POTS, STARTER_RECIPES, STARTER_TARGETS, STARTER_WEEK } from './mealsStarter.js'

const SETTINGS_KEY = 'meals'
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function fail(message, status = 400, code = 'VALIDATION') {
  const err = new Error(message)
  err.status = status
  err.code = code
  return err
}
export function requireDate(date) {
  if (!DATE_RE.test(date || '') || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) throw fail('A date like 2026-01-31 is needed')
  return date
}
/** Calendar arithmetic on plain dates, so no time zone can shift the day. */
export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay()

export const parse = (text, fallback) => {
  try { return text ? JSON.parse(text) : fallback } catch { return fallback }
}

export async function insertRow(table, row, conflict = 'ON CONFLICT DO NOTHING') {
  const keys = Object.keys(row)
  return db.prepare(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map((k) => `@${k}`).join(',')}) ${conflict}`).run(row)
}

// ─── Settings + first-run setup ──────────────────────────────────────────────

export async function readSettings() {
  const row = await db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SETTINGS_KEY)
  return parse(row?.value, null)
}
export async function writeSettings(value) {
  await insertRow('app_settings', { key: SETTINGS_KEY, value: JSON.stringify(value) }, 'ON CONFLICT(key) DO UPDATE SET value = excluded.value')
  return value
}

/** Nutrition of a family pot per its reference quantity (whole pot, or all its portions). */
export function potFields(pot, foods) {
  const resolved = pot.items.map((i) => resolveItem(i, foods))
  const total = sumItems(resolved)
  const byWeight = pot.cooked_weight > 0
  const out = {
    unit: byWeight ? 'g' : 'each',
    unit_label: byWeight ? '' : 'portion',
    ref_qty: byWeight ? pot.cooked_weight : pot.portions,
    measures: JSON.stringify(byWeight && pot.portions > 0 ? [{ name: '1 portion', qty: pot.cooked_weight / pot.portions }] : []),
    oil: resolved.reduce((a, i) => a + (i.is_oil ? i.qty : 0), 0),
  }
  // A pot with a missing value is unknown, not lower.
  for (const n of NUTRIENTS) out[n] = total.unknown.includes(n) ? null : total[n]
  return out
}

/** Load the starter pack once. Safe to run again: existing rows are never touched. */
async function setup(startDate) {
  const ts = now()
  const stamp = { created_at: ts, updated_at: ts }
  const foodRow = ({ measures, buy_parts, pot, ...f }) => ({
    ...f,
    measures: typeof measures === 'string' ? measures : JSON.stringify(measures || []),
    buy_parts: JSON.stringify(buy_parts || []),
    pot: pot ? JSON.stringify(pot) : null,
    original: pot ? null : JSON.stringify({ unit: f.unit, ref_qty: f.ref_qty, kcal: f.kcal, protein: f.protein }),
    ...stamp,
  })
  await Promise.all(STARTER_FOODS.map((f) => insertRow('meal_foods', foodRow(f))))
  const foods = new Map(STARTER_FOODS.map((f) => [f.id, f]))
  await Promise.all(STARTER_POTS.map((p) => insertRow('meal_foods', foodRow({ ...p, ...potFields(p.pot, foods) }))))
  await Promise.all(STARTER_RECIPES.map(({ slots, items, steps, variants = [], ...r }, i) => insertRow('meal_recipes', {
    ...r, slots: JSON.stringify(slots), items: JSON.stringify(items), steps: JSON.stringify(steps), variants: JSON.stringify(variants), sort_order: i, ...stamp,
  })))
  await Promise.all(Object.entries(STARTER_WEEK).flatMap(([weekday, codes]) => codes.map((code, i) => {
    const [recipe_id, variant_id = null] = code.split(':')
    return insertRow('meal_template', { weekday: Number(weekday), slot: SLOTS[i].key, recipe_id, variant_id })
  })))
  // Written last, so an interrupted setup simply runs again.
  await insertRow('app_settings', { key: SETTINGS_KEY, value: JSON.stringify({ ...STARTER_TARGETS, start_date: startDate }) })
}

let ready = false
export async function ensureMeals(startDate) {
  if (ready) return
  if (!(await readSettings())) await setup(startDate)
  ready = true
}

// ─── Reading foods and recipes ───────────────────────────────────────────────

const decodeFood = (f) => ({
  ...f,
  measures: parse(f.measures, []),
  buy_parts: parse(f.buy_parts, []),
  pot: parse(f.pot, null),
  original: parse(f.original, null),
})

/** Everything needed to turn stored ids into real meals. */
export async function loadLibrary() {
  const [foodRows, recipeRows, templateRows, settings] = await Promise.all([
    db.prepare('SELECT * FROM meal_foods ORDER BY name').all(),
    db.prepare('SELECT * FROM meal_recipes ORDER BY sort_order, name').all(),
    db.prepare('SELECT * FROM meal_template').all(),
    readSettings(),
  ])
  const foods = new Map(foodRows.map((f) => [f.id, decodeFood(f)]))
  await subtractEaten(foods)
  const recipes = new Map(recipeRows.map((r) => [r.id, {
    ...r,
    slots: parse(r.slots, []), items: parse(r.items, []), steps: parse(r.steps, []), variants: parse(r.variants, []),
  }]))
  for (const r of recipes.values()) {
    const base = r.shares_with && recipes.get(r.shares_with)
    if (base) r.items = base.items
  }
  const template = new Map(templateRows.map((t) => [`${t.weekday}:${t.slot}`, { ...t, items: parse(t.items, null) }]))
  return { foods, recipes, template, settings }
}

/** Stock on hand = what you counted, minus what you've logged since counting it. */
async function subtractEaten(foods) {
  const counted = [...foods.values()].filter((f) => f.on_hand > 0 && f.on_hand_at)
  if (!counted.length) return
  const since = counted.map((f) => f.on_hand_at).sort()[0]
  const logs = await db.prepare('SELECT items, created_at FROM meal_logs WHERE created_at > ?').all(since)
  for (const log of logs) {
    for (const i of parse(log.items, [])) {
      const f = foods.get(i.food_id)
      if (f?.on_hand > 0 && f.on_hand_at && log.created_at > f.on_hand_at) f.on_hand = Math.max(0, f.on_hand - i.qty)
    }
  }
}

/** Stored item {key, food_id, qty} or one-off item → full item with nutrition. */
export function resolveItem(raw, foods) {
  const f = raw.food_id && foods.get(raw.food_id)
  if (!f) return { ...raw, state: raw.state || '', unit: raw.unit || 'g', unit_label: raw.unit_label || '', ref_qty: raw.ref_qty || raw.qty || 1, source: raw.source || 'estimate' }
  const { id: _id, archived: _a, created_at: _c, updated_at: _u, on_hand_at: _o, original: _g, barcode: _b, pot, buy_yield: _y, buy_state: _s, buy_parts: _p, pack_qty: _q, notes: _n, ...food } = f
  return { ...food, is_pot: Boolean(pot), key: raw.key, food_id: raw.food_id, qty: raw.qty, ...(raw.oil_ok ? { oil_ok: true } : {}) }
}

export function recipeItems(recipe, variantId) {
  const variant = variantId && recipe?.variants.find((v) => v.id === variantId)
  return variant?.items || recipe?.items || []
}
export function recipeName(recipe, variantId) {
  const variant = variantId && recipe?.variants.find((v) => v.id === variantId)
  return variant ? `${recipe.name} (${variant.name.charAt(0).toLowerCase()}${variant.name.slice(1)})` : recipe?.name
}

/** What the clients see: recipes and variants with nutrition filled in. */
export async function getLibrary() {
  const lib = await loadLibrary()
  const recipes = [...lib.recipes.values()].filter((r) => !r.archived).map((r) => {
    const full = (items) => items.map((i) => resolveItem(i, lib.foods))
    return {
      ...r,
      items: full(r.items),
      variants: r.variants.map((v) => ({ ...v, items: full(v.items || r.items), own_items: Boolean(v.items), steps: v.steps || r.steps, own_steps: Boolean(v.steps) })),
    }
  })
  return {
    settings: lib.settings,
    foods: [...lib.foods.values()].filter((f) => !f.archived),
    recipes,
    template: [...lib.template.values()].map(({ items, ...t }) => ({ ...t, custom: Boolean(items) })),
  }
}

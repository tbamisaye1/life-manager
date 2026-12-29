import { z } from 'zod'
import { localDateStr } from '../lib/helpers.js'
import { SLOTS, roundHalfUp, sumItems } from '../lib/mealMath.js'
import { ensureMeals, fail, loadLibrary, recipeItems, resolveItem } from '../lib/mealStore.js'

export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const slotSchema = z.enum(SLOTS.map((s) => s.key)).describe('snack1 = morning snack, snack2 = afternoon snack')
const qty = z.number().min(0)

export const itemsSchema = z.array(z.object({
  food: z.string().optional().describe('food name or id from list_foods'),
  qty: qty.describe("amount in the food's own unit (g, ml or each)"),
  name: z.string().optional().describe('only for a one-off item that is not a saved food'),
  unit: z.enum(['g', 'ml', 'each']).optional().describe('one-off items only'),
  kcal: z.number().min(0).optional().describe('one-off items only: total for this qty, as are the other nutrients'),
  protein: z.number().min(0).optional(),
  carbs: z.number().min(0).optional(),
  fat: z.number().min(0).optional(),
  fibre: z.number().min(0).optional(),
})).min(1).max(40)

export const changesSchema = z.array(z.object({
  item: z.string().describe('ingredient already in the meal: name, name fragment or food_id'),
  qty: qty.optional().describe('new amount; 0 removes it'),
  swap_for: z.string().optional().describe('food name or id to use instead. Give qty too if the units differ'),
})).min(1).max(40)

/** Find one thing by id, exact name, then unique name fragment. Never guesses between several. */
export function pick(list, query, what) {
  const q = String(query ?? '').trim().toLowerCase()
  if (!q) throw fail(`Say which ${what}`)
  const byId = list.find((x) => (x.id || x.food_id) === String(query).trim())
  if (byId) return byId
  const active = list.filter((x) => !x.archived)
  const exact = active.filter((x) => x.name.toLowerCase() === q)
  const words = q.split(/\s+/)
  const hits = exact.length ? exact : active.filter((x) => words.every((w) => x.name.toLowerCase().includes(w)))
  if (hits.length === 1) return hits[0]
  if (!hits.length) throw fail(`No ${what} matching "${query}"`, 404, 'NOT_FOUND')
  const err = fail(`More than one ${what} matches "${query}". Call again with an id.`)
  err.matches = hits.slice(0, 15).map((x) => ({ id: x.id || x.food_id || x.key, name: x.name, state: x.state || undefined }))
  throw err
}

export function pickRecipe(lib, recipe, variant) {
  const r = pick([...lib.recipes.values()], recipe, 'recipe')
  return { recipe: r, variant_id: variant ? pick(r.variants, variant, 'version of that recipe').id : null }
}

/** Tool items → stored items. `known` keeps the keys of planned items, so leftovers add up. */
export function toItems(items, lib, known = []) {
  return items.map(({ food, name, ...i }) => {
    if (!food) return { ...i, name, ref_qty: i.qty || 1 }
    const { id } = pick([...lib.foods.values()], food, 'food')
    return { key: known.find((k) => k.food_id === id)?.key, food_id: id, qty: i.qty }
  })
}

/** Apply small edits to an existing ingredient list. */
export function applyChanges(current, changes, lib) {
  // Match on key, so the same food listed twice stays two ingredients.
  const list = current.map((i, n) => ({ ...i, key: i.key || `${i.food_id}-${n}` }))
  for (const { item, qty: amount, swap_for } of changes) {
    const byKey = list.find((i) => i.key === item)
    const target = byKey || pick(list.map((i) => ({ ...i, id: undefined })), item, 'ingredient in this meal')
    const at = list.findIndex((i) => i.key === target.key)
    if (swap_for) {
      const food = pick([...lib.foods.values()], swap_for, 'food')
      if (amount === undefined && food.unit !== list[at].unit) throw fail(`${food.name} is measured in ${food.unit}, so give a qty`)
      list[at] = { ...resolveItem({ food_id: food.id, qty: amount ?? list[at].qty }, lib.foods), key: `${food.id}-swap-${at}` }
    } else if (amount === undefined) throw fail('Each change needs a qty or swap_for')
    else list[at] = { ...list[at], qty: amount }
  }
  return list.filter((i) => i.qty > 0)
}

const numbers = (t) => ({
  kcal: t.kcal == null ? null : roundHalfUp(t.kcal),
  protein: t.protein == null ? null : roundHalfUp(t.protein, 1),
  ...(t.unknown?.length ? { missing_data_for: t.unknown } : {}),
})
export const showItem = (i) => ({ food_id: i.food_id || undefined, name: i.name, state: i.state || undefined, qty: roundHalfUp(i.qty, 2), unit: i.unit_label || i.unit })
const showLog = (l) => ({ log_id: l.id, name: l.name, ...numbers(sumItems(l.items)), items: l.items.map(showItem) })

export const showDay = (d) => ({
  date: d.date,
  targets: d.targets,
  totals: { eaten: numbers(d.totals.eaten), planned: numbers(d.totals.planned), forecast: numbers(d.totals.forecast) },
  meals: d.slots.map((s) => ({
    slot: s.slot, status: s.status, name: s.name, recipe_id: s.recipe_id || undefined, variant_id: s.variant_id || undefined,
    changed_from_weekly_plan: s.changed || undefined, planned: numbers(s.planned), items: s.items.map(showItem),
    logged: s.logs.length ? s.logs.map(showLog) : undefined,
  })),
  extras: d.extras.map(showLog),
})

export function showRecipe(r, lib, detail = false) {
  const full = (items) => items.map((i) => resolveItem(i, lib.foods))
  return {
    id: r.id, name: r.name, meals: r.slots, ...numbers(sumItems(full(r.items))), archived: r.archived ? true : undefined,
    versions: r.variants.length ? r.variants.map((v) => ({
      id: v.id, name: v.name, ...numbers(sumItems(full(recipeItems(r, v.id)))),
      ...(detail ? { items: full(recipeItems(r, v.id)).map(showItem), steps: v.steps || r.steps } : {}),
    })) : undefined,
    ...(detail ? { items: full(r.items).map(showItem), steps: r.steps, prep_min: r.prep_min, cook_min: r.cook_min, notes: r.notes || undefined } : {}),
  }
}

export function exactlyOne(args, keys) {
  const given = keys.filter((k) => args[k] !== undefined && args[k] !== false)
  if (given.length !== 1) throw fail(`Pass exactly one of: ${keys.join(', ')}`)
}

/** Register a tool that sets meals up first and turns expected errors into plain messages. */
export const mealTool = (server, jsonResult) => (name, description, inputSchema, handler) =>
  server.registerTool(name, { description, inputSchema }, async (args) => {
    try {
      await ensureMeals(localDateStr())
      return jsonResult(await handler(args, await loadLibrary()))
    } catch (err) {
      if (!err.status) throw err
      return jsonResult({ ok: false, message: err.message, matches: err.matches })
    }
  })

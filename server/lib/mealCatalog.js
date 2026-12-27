import { db } from '../db/index.js'
import { newId, now, buildUpdate } from './helpers.js'
import { NUTRIENTS } from './mealMath.js'
import { cleanItems } from './mealDays.js'
import { DATE_RE, fail, getLibrary, insertRow, loadLibrary, parse, potFields, readSettings, writeSettings } from './mealStore.js'

const number = (v, label, { min = 0, required = false } = {}) => {
  if (v === '' || v == null) {
    if (required) throw fail(`${label} is needed`)
    return null
  }
  const n = Number(v)
  if (!Number.isFinite(n) || n < min) throw fail(`${label} can't be ${n < 0 ? 'negative' : 'that value'}`)
  return n
}
const positive = (v, label) => {
  const n = number(v, label, { required: true })
  if (!(n > 0)) throw fail(`${label} must be more than zero`)
  return n
}
const text = (v) => String(v ?? '').trim()

// ─── Foods ───────────────────────────────────────────────────────────────────

const FOOD_COLS = ['name', 'state', 'unit', 'unit_label', 'ref_qty', ...NUTRIENTS, 'source', 'barcode', 'notes', 'measures', 'is_oil', 'bone_in', 'oil', 'pot', 'buy_yield', 'buy_state', 'pack_qty', 'on_hand', 'on_hand_at', 'archived']

function foodPatch(body, foods) {
  const out = {}
  const has = (k) => k in body
  if (has('name')) { out.name = text(body.name); if (!out.name) throw fail('Give the food a name') }
  for (const k of ['state', 'unit_label', 'barcode', 'notes', 'buy_state']) if (has(k)) out[k] = text(body[k])
  if (has('unit')) { if (!['g', 'ml', 'each'].includes(body.unit)) throw fail('Choose grams, millilitres or whole items'); out.unit = body.unit }
  if (has('source')) out.source = body.source === 'label' ? 'label' : 'estimate'
  if (has('ref_qty')) out.ref_qty = positive(body.ref_qty, 'The amount these numbers are for')
  for (const n of NUTRIENTS) if (has(n)) out[n] = number(body[n], n)
  if (has('buy_yield')) out.buy_yield = positive(body.buy_yield, 'Cooked weight per 1 bought')
  if (has('pack_qty')) out.pack_qty = body.pack_qty === '' || body.pack_qty == null ? null : positive(body.pack_qty, 'Pack size')
  if (has('bone_in')) out.bone_in = body.bone_in ? 1 : 0
  if (has('archived')) out.archived = body.archived ? 1 : 0
  if (has('on_hand')) { out.on_hand = number(body.on_hand, 'Stock'); out.on_hand_at = out.on_hand == null ? null : now() }
  if (has('measures')) {
    if (!Array.isArray(body.measures)) throw fail('measures must be a list')
    out.measures = JSON.stringify(body.measures.map((m) => ({ name: text(m.name) || 'My measure', qty: positive(m.qty, 'The weight of your measure') })))
  }
  if (body.pot) {
    const items = cleanItems(body.pot.items)
    for (const i of items) if (foods.get(i.food_id)?.pot) throw fail("A family pot can't contain another family pot")
    const cooked = number(body.pot.cooked_weight, 'Cooked weight')
    const portions = number(body.pot.portions, 'Portions')
    if (!(cooked > 0) && !(portions > 0)) throw fail('Enter the cooked weight, or how many equal portions it makes')
    const pot = { items, cooked_weight: cooked || null, portions: portions || null }
    Object.assign(out, { pot: JSON.stringify(pot), ...potFields(pot, foods) })
  }
  return out
}

/** A food's unit is baked into every saved amount, so it can't change once used. */
async function assertUnitFree(food, unit) {
  if (!unit || unit === food.unit) return
  const like = `%"food_id":"${food.id}"%`
  const used = await db.prepare(`SELECT 1 x FROM meal_recipes WHERE items LIKE @like OR variants LIKE @like
    UNION SELECT 1 FROM meal_plan WHERE items LIKE @like UNION SELECT 1 FROM meal_template WHERE items LIKE @like
    UNION SELECT 1 FROM meal_foods WHERE pot LIKE @like`).get({ like })
  if (used) throw fail('Your meals already use this food in its current unit. Save it as a new food to measure it differently', 409, 'UNIT_IN_USE')
}

/** Pots store worked-out numbers, so refresh them when an ingredient's label changes. */
async function refreshPots(foodId) {
  const { foods } = await loadLibrary()
  for (const f of foods.values()) {
    if (!f.pot?.items.some((i) => i.food_id === foodId)) continue
    const upd = buildUpdate('meal_foods', f.id, potFields(f.pot, foods), FOOD_COLS)
    await db.prepare(upd.sql).run(upd.params)
  }
}

export async function createFood(body) {
  const { foods } = await loadLibrary()
  const patch = foodPatch({ name: '', ref_qty: '', ...body, ...(body.pot ? { ref_qty: 1 } : {}) }, foods)
  const ts = now()
  const id = newId()
  await insertRow('meal_foods', { id, ...patch, created_at: ts, updated_at: ts })
  return { id, library: await getLibrary() }
}

export async function updateFood(id, body) {
  const { foods } = await loadLibrary()
  const food = foods.get(id)
  if (!food) throw fail('Food not found', 404, 'NOT_FOUND')
  const patch = foodPatch(body, foods)
  await assertUnitFree(food, patch.unit)
  const upd = buildUpdate('meal_foods', id, patch, FOOD_COLS)
  if (upd) await db.prepare(upd.sql).run(upd.params)
  if (NUTRIENTS.concat('ref_qty').some((k) => k in patch)) await refreshPots(id)
  return { id, library: await getLibrary() }
}

// ─── Recipes ─────────────────────────────────────────────────────────────────

const RECIPE_COLS = ['name', 'slots', 'items', 'shares_with', 'steps', 'variants', 'prep_min', 'cook_min', 'time_note', 'notes', 'favourite', 'archived']
const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack']
const stored = (items) => cleanItems(items).filter((i) => i.qty > 0).map(({ oil_ok: _ok, ...i }) => i)
const steps = (list) => {
  if (!Array.isArray(list)) throw fail('steps must be a list')
  return list.map(text).filter(Boolean)
}

function recipePatch(body) {
  const out = {}
  const has = (k) => k in body
  if (has('name')) { out.name = text(body.name); if (!out.name) throw fail('Give the recipe a name') }
  if (has('slots')) {
    const list = (body.slots || []).filter((s) => MEAL_TYPES.includes(s))
    if (!list.length) throw fail('Choose when you eat this')
    out.slots = JSON.stringify(list)
  }
  if (has('items')) out.items = JSON.stringify(stored(body.items))
  if (has('steps')) out.steps = JSON.stringify(steps(body.steps))
  if (has('variants')) {
    out.variants = JSON.stringify((body.variants || []).map((v) => ({
      id: text(v.id) || newId(), name: text(v.name) || 'Variation',
      ...(v.items ? { items: stored(v.items) } : {}), ...(v.steps ? { steps: steps(v.steps) } : {}),
    })))
  }
  for (const k of ['prep_min', 'cook_min']) if (has(k)) { const n = number(body[k], 'Time'); out[k] = n == null ? null : Math.round(n) }
  for (const k of ['time_note', 'notes']) if (has(k)) out[k] = text(body[k])
  if (has('favourite')) out.favourite = body.favourite ? 1 : 0
  if (has('archived')) out.archived = body.archived ? 1 : 0
  return out
}

export async function createRecipe(body) {
  const patch = recipePatch({ name: '', slots: [], items: [], ...body })
  const ts = now()
  const id = newId()
  const { m } = await db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 m FROM meal_recipes').get()
  await insertRow('meal_recipes', { id, ...patch, sort_order: m, created_at: ts, updated_at: ts })
  return { id, library: await getLibrary() }
}

export async function updateRecipe(id, body) {
  const row = await db.prepare('SELECT * FROM meal_recipes WHERE id = ?').get(id)
  if (!row) throw fail('Recipe not found', 404, 'NOT_FOUND')
  const patch = recipePatch(body)
  // Two dishes can share one ingredient list: editing either edits the shared one.
  if (patch.items && row.shares_with) {
    const upd = buildUpdate('meal_recipes', row.shares_with, { items: patch.items }, RECIPE_COLS)
    await db.prepare(upd.sql).run(upd.params)
    delete patch.items
  }
  // "Update saved recipe" on a version changes that version only.
  if (body.variant_id) {
    const variants = parse(row.variants, [])
    const v = variants.find((x) => x.id === body.variant_id)
    if (!v) throw fail('That version of the recipe no longer exists', 404, 'NOT_FOUND')
    if (patch.items) v.items = parse(patch.items, [])
    if (patch.steps) v.steps = parse(patch.steps, [])
    delete patch.items
    delete patch.steps
    patch.variants = JSON.stringify(variants)
  }
  const upd = buildUpdate('meal_recipes', id, patch, RECIPE_COLS)
  if (upd) await db.prepare(upd.sql).run(upd.params)
  return { id, library: await getLibrary() }
}

export async function updateSettings(body) {
  const next = { ...(await readSettings()) }
  if ('kcal' in body) next.kcal = positive(body.kcal, 'Calorie target')
  if ('protein' in body) next.protein = positive(body.protein, 'Protein target')
  if ('start_date' in body) {
    if (body.start_date && !DATE_RE.test(body.start_date)) throw fail('Choose a start date')
    next.start_date = body.start_date || null
  }
  return writeSettings(next)
}

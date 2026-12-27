import { db } from '../db/index.js'
import { newId, now } from './helpers.js'
import { SLOTS, addTotals, remainingItems, slotMeta, sumItems } from './mealMath.js'
import { addDays, fail, insertRow, loadLibrary, parse, recipeItems, recipeName, requireDate, resolveItem, weekdayOf } from './mealStore.js'

const decodeLog = (l) => ({ ...l, items: parse(l.items, []) })
const decodePlan = (p) => p && { ...p, items: parse(p.items, null), dropped: parse(p.dropped, []) }

function requireSlot(slot) {
  if (!slotMeta(slot)) throw fail('Unknown meal slot')
  return slot
}

/** Check quantities coming from a client. Returns stored-shape items with unique keys. */
export function cleanItems(input, { allowEmpty = false } = {}) {
  if (!Array.isArray(input)) throw fail('items must be a list')
  const seen = new Set()
  const items = input.map((i) => {
    const qty = Number(i?.qty)
    if (i?.qty === '' || i?.qty == null || !Number.isFinite(qty)) throw fail('Every ingredient needs an amount')
    if (qty < 0) throw fail("Amounts can't be negative")
    let key = String(i.key || i.food_id || newId())
    if (seen.has(key)) key = newId()
    seen.add(key)
    if (i.food_id) return { key, food_id: String(i.food_id), qty, ...(i.oil_ok ? { oil_ok: true } : {}) }
    // One-off item typed in by hand: it carries its own nutrition.
    if (!i.name?.trim()) throw fail('Give the item a name')
    const num = (v, label) => {
      if (v == null || v === '') return null
      if (!Number.isFinite(Number(v)) || Number(v) < 0) throw fail(`${label} must be zero or more`)
      return Number(v)
    }
    const ref = num(i.ref_qty, 'Portion')
    return {
      key, name: i.name.trim(), state: String(i.state || ''), unit: ['g', 'ml', 'each'].includes(i.unit) ? i.unit : 'each', unit_label: String(i.unit_label || ''),
      qty, ref_qty: ref > 0 ? ref : qty || 1, source: i.source === 'label' ? 'label' : 'estimate',
      kcal: num(i.kcal, 'kcal'), protein: num(i.protein, 'Protein'), carbs: num(i.carbs, 'Carbs'), fat: num(i.fat, 'Fat'), fibre: num(i.fibre, 'Fibre'),
    }
  })
  if (!allowEmpty && !items.some((i) => i.qty > 0)) throw fail('Add at least one ingredient')
  return items
}
function requireFoods(items, lib) {
  for (const i of items) if (i.food_id && !lib.foods.has(i.food_id)) throw fail('That food no longer exists', 404, 'NOT_FOUND')
  return items
}

/** Only the fields a log needs: the numbers as they were when eaten. */
const snapshot = (i) => ({
  key: i.key, food_id: i.food_id || null, name: i.name, state: i.state, unit: i.unit, unit_label: i.unit_label, qty: i.qty, ref_qty: i.ref_qty,
  kcal: i.kcal ?? null, protein: i.protein ?? null, carbs: i.carbs ?? null, fat: i.fat ?? null, fibre: i.fibre ?? null,
  source: i.source, is_oil: i.is_oil || 0, oil: i.oil || 0,
})

function buildSlot(date, meta, plan, lib, logs) {
  const start = lib.settings?.start_date
  const template = !start || date >= start ? lib.template.get(`${weekdayOf(date)}:${meta.key}`) : null
  const source = plan || template
  const recipe = source?.recipe_id ? lib.recipes.get(source.recipe_id) : null
  const dropped = plan?.dropped || []
  const planned = (source?.items || recipeItems(recipe, source?.variant_id))
    .map((i, n) => resolveItem({ ...i, key: i.key || `${i.food_id}-${n}` }, lib.foods))
  const open = remainingItems(planned.filter((i) => !dropped.includes(i.key)), logs)
  const eatenAll = logs.length > 0 && (plan?.closed || !open.length)
  const status = plan?.skipped ? 'skipped' : eatenAll ? 'eaten' : logs.length ? 'partial' : planned.length ? 'planned' : 'empty'
  const remaining = status === 'planned' || status === 'partial' ? open : []
  return {
    slot: meta.key, label: meta.label, type: meta.type, status,
    recipe_id: recipe?.id || null, variant_id: source?.variant_id || null,
    name: recipeName(recipe, source?.variant_id) || planned.map((i) => i.name).join(', ') || 'Nothing planned',
    customised: Boolean(plan?.items) && !plan.frozen,
    changed: Boolean(plan) && plan.frozen !== 2,
    items: planned, remaining, logs,
    planned: sumItems(planned), left: sumItems(remaining), eaten: addTotals(...logs.map((l) => sumItems(l.items))),
  }
}

function buildDay(date, lib, { plans, logs, gym, checkins }) {
  const dayLogs = logs.filter((l) => l.date === date)
  const slots = SLOTS.map((meta) => buildSlot(date, meta, plans.find((p) => p.date === date && p.slot === meta.key), lib, dayLogs.filter((l) => l.slot === meta.key)))
  const extras = dayLogs.filter((l) => l.slot === 'extra')
  const eaten = addTotals(...slots.map((s) => s.eaten), ...extras.map((l) => sumItems(l.items)))
  const planned = addTotals(...slots.filter((s) => s.status !== 'skipped').map((s) => s.planned))
  const forecast = addTotals(eaten, ...slots.map((s) => s.left))
  const checkin = checkins.find((c) => c.date === date) || null
  const done = slots.every((s) => ['eaten', 'skipped', 'empty'].includes(s.status)) && dayLogs.length > 0
  return {
    date, targets: { kcal: lib.settings.kcal, protein: lib.settings.protein }, slots, extras,
    totals: { eaten, planned, forecast },
    logging: !dayLogs.length && !checkin?.complete ? 'none' : done || checkin?.complete ? 'complete' : 'incomplete',
    gym: gym.filter((w) => w.date === date).map(({ title, completed }) => ({ title: title || 'Workout', completed: Boolean(completed) })),
    checkin,
  }
}

export async function getDays(from, to) {
  requireDate(from)
  requireDate(to)
  const lib = await loadLibrary()
  const range = (table, cols = '*') => db.prepare(`SELECT ${cols} FROM ${table} WHERE date >= ? AND date <= ?`).all(from, to)
  const [plans, logs, workouts, checkins, routines] = await Promise.all([
    range('meal_plan'), db.prepare('SELECT * FROM meal_logs WHERE date >= ? AND date <= ? ORDER BY created_at, id').all(from, to),
    range('gym_workouts', 'date, title, completed, routine_id'), range('meal_checkins'),
    db.prepare('SELECT id, name, weekday FROM gym_routines WHERE weekday IS NOT NULL').all(),
  ])
  const days = []
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) {
    const done = workouts.filter((w) => w.date === d)
    // Read-only: a scheduled routine counts as a session until a workout exists.
    const scheduled = done.length ? [] : routines.filter((r) => r.weekday === weekdayOf(d)).map((r) => ({ date: d, title: r.name, completed: 0 }))
    days.push(buildDay(d, lib, { plans: plans.map(decodePlan), logs: logs.map(decodeLog), gym: [...done, ...scheduled], checkins }))
  }
  return { days, lib }
}
export const getDay = async (date) => (await getDays(date, date)).days[0]

// ─── Planning ────────────────────────────────────────────────────────────────

async function savePlan(date, slot, fields) {
  const row = { date, slot, recipe_id: null, variant_id: null, items: null, frozen: 0, dropped: '[]', skipped: 0, closed: 0, ...fields, updated_at: now() }
  const sets = Object.keys(row).filter((k) => !['date', 'slot'].includes(k)).map((k) => `${k} = excluded.${k}`).join(', ')
  await insertRow('meal_plan', row, `ON CONFLICT (date, slot) DO UPDATE SET ${sets}`)
}
const getPlan = async (date, slot) => decodePlan(await db.prepare('SELECT * FROM meal_plan WHERE date = ? AND slot = ?').get(date, slot))
const json = (items) => (items ? JSON.stringify(items) : null)
/** Quantities you chose for a slot, ignoring ones frozen by logging. NULL = follow the recipe. */
const ownItems = (plan, template) => (!plan || plan.frozen === 2 ? template?.items || null : plan.frozen ? null : plan.items)

/** Swap, resize, skip or close one slot. Never records food as eaten. */
export async function planSlot(date, slot, body) {
  requireDate(date)
  requireSlot(slot)
  const { days: [day], lib } = await getDays(date, date)
  const current = day.slots.find((s) => s.slot === slot)
  const plan = await getPlan(date, slot)

  if ('closed' in body) {
    if (!current.logs.length) throw fail('Nothing has been logged for this meal yet', 409, 'CONFLICT')
    await savePlan(date, slot, { ...plan, items: json(plan?.items), dropped: JSON.stringify(plan?.dropped || []), closed: body.closed ? 1 : 0 })
    return getDay(date)
  }
  if (current.logs.length) throw fail('You already logged some of this meal. Undo that first to change the plan', 409, 'CONFLICT')

  const next = {
    recipe_id: plan ? plan.recipe_id : current.recipe_id,
    variant_id: plan ? plan.variant_id : current.variant_id,
    items: plan ? plan.items : lib.template.get(`${weekdayOf(date)}:${slot}`)?.items || null,
    skipped: plan?.skipped || 0,
  }
  if ('recipe_id' in body) {
    const recipe = body.recipe_id ? lib.recipes.get(body.recipe_id) : null
    if (body.recipe_id && !recipe) throw fail('That recipe no longer exists', 404, 'NOT_FOUND')
    if (body.variant_id && !recipe?.variants.some((v) => v.id === body.variant_id)) throw fail('That version of the recipe no longer exists', 404, 'NOT_FOUND')
    Object.assign(next, { recipe_id: recipe?.id || null, variant_id: body.variant_id || null, items: null, skipped: 0 })
  }
  if ('items' in body) next.items = body.items ? requireFoods(cleanItems(body.items), lib) : null
  if ('skipped' in body) next.skipped = body.skipped ? 1 : 0
  await savePlan(date, slot, { ...next, items: json(next.items) })
  return getDay(date)
}

/** Put a slot back to what the weekly template says. */
export async function resetSlot(date, slot) {
  const day = await getDay(requireDate(date))
  if (day.slots.find((s) => s.slot === requireSlot(slot)).logs.length) throw fail('Undo what you logged before resetting this meal', 409, 'CONFLICT')
  await db.prepare('DELETE FROM meal_plan WHERE date = ? AND slot = ?').run(date, slot)
  return getDay(date)
}

/** Copy planned meals onto other dates. Slots with anything logged are left alone. */
async function copySlots(pairs, lib) {
  const dates = pairs.flatMap((p) => [p.from, p.to]).sort()
  const { days } = await getDays(dates[0], dates.at(-1))
  const find = (date, slot) => days.find((d) => d.date === date).slots.find((s) => s.slot === slot)
  const kept = []
  const writes = []
  for (const { from, fromSlot, to, toSlot } of pairs) {
    if (find(to, toSlot).logs.length) { kept.push({ date: to, slot: toSlot }); continue }
    const plan = await getPlan(from, fromSlot)
    const src = find(from, fromSlot)
    if (src.status === 'empty') continue
    writes.push([to, toSlot, { recipe_id: src.recipe_id, variant_id: src.variant_id, items: json(ownItems(plan, lib.template.get(`${weekdayOf(from)}:${fromSlot}`))) }])
  }
  for (const w of writes) await savePlan(...w)
  return { copied: writes.length, kept }
}
export async function copyMeal({ from_date, from_slot, to_date, to_slot }) {
  requireDate(from_date); requireDate(to_date); requireSlot(from_slot); requireSlot(to_slot)
  if (Math.abs(Date.parse(to_date) - Date.parse(from_date)) > 370 * 864e5) throw fail('Pick a date within a year')
  const out = await copySlots([{ from: from_date, fromSlot: from_slot, to: to_date, toSlot: to_slot }], await loadLibrary())
  if (out.kept.length) throw fail("You've already logged that meal, so it was left alone", 409, 'CONFLICT')
  return out
}
export async function copyWeek({ from, to }) {
  requireDate(from); requireDate(to)
  if (from === to) throw fail('Pick a different week to copy to')
  if (Math.abs(Date.parse(to) - Date.parse(from)) > 370 * 864e5) throw fail('Pick a week within a year')
  const pairs = Array.from({ length: 7 }, (_, n) => SLOTS.map((s) => ({ from: addDays(from, n), fromSlot: s.key, to: addDays(to, n), toSlot: s.key }))).flat()
  return copySlots(pairs, await loadLibrary())
}

/** Change the repeating week: one slot, or every slot from a week you've arranged. */
export async function setTemplateSlot({ weekday, slot, recipe_id, variant_id }) {
  requireSlot(slot)
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) throw fail('Unknown weekday')
  const lib = await loadLibrary()
  if (recipe_id && !lib.recipes.has(recipe_id)) throw fail('That recipe no longer exists', 404, 'NOT_FOUND')
  await writeTemplate({ weekday, slot, recipe_id: recipe_id || null, variant_id: variant_id || null, items: null })
}
const writeTemplate = (row) =>
  insertRow('meal_template', row, 'ON CONFLICT (weekday, slot) DO UPDATE SET recipe_id = excluded.recipe_id, variant_id = excluded.variant_id, items = excluded.items')

export async function templateFromWeek(from) {
  const { days, lib } = await getDays(requireDate(from), addDays(from, 6))
  for (const day of days) {
    for (const s of day.slots) {
      const plan = await getPlan(day.date, s.slot)
      const items = ownItems(plan, lib.template.get(`${weekdayOf(day.date)}:${s.slot}`))
      await writeTemplate({ weekday: weekdayOf(day.date), slot: s.slot, recipe_id: s.recipe_id, variant_id: s.variant_id, items: json(items) })
    }
  }
}

// ─── Logging ─────────────────────────────────────────────────────────────────

const findRequest = (id) => (id ? db.prepare('SELECT * FROM meal_logs WHERE request_id = ?').get(id) : null)

/** Keep snapshot numbers for items that were planned/logged; look up anything new. */
function eatenItems(input, known, lib) {
  return requireFoods(cleanItems(input, { allowEmpty: true }), lib)
    .filter((i) => i.qty > 0)
    .map((i) => {
      const before = known.find((k) => k.key === i.key && (k.food_id || null) === (i.food_id || null))
      return snapshot(before && i.food_id ? { ...before, qty: i.qty } : resolveItem(i, lib.foods))
    })
}

/**
 * Record food for a slot. Without `items` it logs whatever is still planned.
 * `close: false` keeps the uneaten part for later; `drop` lists planned items
 * that were replaced or removed, so they never come back as leftovers.
 * Repeating a request_id, or tapping twice, changes nothing.
 */
export async function logMeal({ request_id, date, slot, items, close = true, drop = [] }) {
  requireDate(date)
  requireSlot(slot)
  for (let attempt = 0; attempt < 5; attempt++) {
    const { days: [day], lib } = await getDays(date, date)
    const s = day.slots.find((x) => x.slot === slot)
    let saved = Boolean(await findRequest(request_id))
    if (!saved) {
      const list = items ? eatenItems(items, s.items, lib) : s.remaining.map(snapshot)
      if (!items && !list.length) {
        if (s.logs.length) return day
        throw fail(s.status === 'skipped' ? 'This meal is skipped. Bring it back first' : 'Nothing is planned here yet', 409, 'CONFLICT')
      }
      if (!list.length) throw fail('Enter how much you ate')
      // The next log number is the row's id, so two taps at once compete for one row.
      const n = Math.max(0, ...s.logs.map((l) => Number(l.id.split('#')[1]) || 0)) + 1
      const ts = now()
      const { changes } = await insertRow('meal_logs', {
        id: `${date}:${slot}#${n}`, request_id: request_id || null, date, slot, name: s.name, recipe_id: s.recipe_id, items: JSON.stringify(list), created_at: ts, updated_at: ts,
      })
      saved = changes > 0 || Boolean(await findRequest(request_id))
    }
    if (!saved) continue // another tap got there first: look again at what's left
    // Freeze the plan, so later recipe edits can't change what "the rest" means.
    const before = await getPlan(date, slot)
    await savePlan(date, slot, {
      recipe_id: s.recipe_id, variant_id: s.variant_id, closed: close ? 1 : 0,
      items: JSON.stringify(s.items.map((i) => (i.food_id ? { key: i.key, food_id: i.food_id, qty: i.qty, ...(i.oil_ok ? { oil_ok: true } : {}) } : snapshot(i)))),
      frozen: before ? before.frozen || (before.items ? 0 : 1) : 2,
      dropped: JSON.stringify([...new Set([...(before?.dropped || []), ...drop.map(String)])]),
    })
    return getDay(date)
  }
  throw fail("Couldn't save that. Please try again", 409, 'CONFLICT')
}

/** Food outside the plan: an extra apple, a wing, a whole new meal. */
export async function logExtra({ request_id, date, name, items }) {
  requireDate(date)
  const lib = await loadLibrary()
  const list = eatenItems(items, [], lib)
  if (!list.length) throw fail('Enter how much you ate')
  const ts = now()
  await insertRow('meal_logs', {
    id: newId(), request_id: request_id || null, date, slot: 'extra', name: name?.trim() || list.map((i) => i.name).join(', '), recipe_id: null, items: JSON.stringify(list), created_at: ts, updated_at: ts,
  })
  return getDay(date)
}

const getLog = async (id) => {
  const row = await db.prepare('SELECT * FROM meal_logs WHERE id = ?').get(id)
  return row && decodeLog(row)
}

export async function editLog(id, { items, name }) {
  const log = await getLog(id)
  if (!log) throw fail("That entry isn't there any more", 404, 'NOT_FOUND')
  const lib = await loadLibrary()
  const list = items ? eatenItems(items, log.items, lib) : log.items
  if (!list.length) throw fail('To remove everything, use Undo instead')
  await db.prepare('UPDATE meal_logs SET items = @items, name = @name, updated_at = @ts WHERE id = @id').run({ id, items: JSON.stringify(list), name: name?.trim() || log.name, ts: now() })
  return getDay(log.date)
}

/** Undo. Deleting the same entry twice is harmless. */
export async function deleteLog(id) {
  const log = await getLog(id)
  if (!log) return null
  await db.prepare('DELETE FROM meal_logs WHERE id = ?').run(id)
  const plan = log.slot === 'extra' ? null : await getPlan(log.date, log.slot)
  if (plan) {
    const left = await db.prepare('SELECT COUNT(*)::int c FROM meal_logs WHERE date = ? AND slot = ?').get(log.date, log.slot)
    const none = left.c === 0
    // Nothing logged any more: put the plan back exactly as it was before logging.
    if (none && plan.frozen === 2) await db.prepare('DELETE FROM meal_plan WHERE date = ? AND slot = ?').run(log.date, log.slot)
    else await savePlan(log.date, log.slot, { ...plan, items: none && plan.frozen ? null : json(plan.items), frozen: none ? 0 : plan.frozen, dropped: none ? '[]' : JSON.stringify(plan.dropped), closed: 0 })
  }
  return getDay(log.date)
}

// ─── Check-ins + trends ──────────────────────────────────────────────────────

export async function saveCheckin(date, body) {
  requireDate(date)
  const before = (await db.prepare('SELECT * FROM meal_checkins WHERE date = ?').get(date)) || {}
  const limits = { weight_kg: [20, 400], waist_cm: [30, 250], body_fat_pct: [1, 75], recovery: [1, 5] }
  const row = { date, weight_kg: null, waist_cm: null, body_fat_pct: null, recovery: null, complete: 0, note: '', ...before }
  for (const [k, [min, max]] of Object.entries(limits)) {
    if (!(k in body)) continue
    const v = body[k] === '' || body[k] == null ? null : Number(body[k])
    if (v != null && !(v >= min && v <= max)) throw fail(`That ${k.split('_')[0]} doesn't look right (${min} to ${max})`)
    row[k] = k === 'recovery' && v != null ? Math.round(v) : v
  }
  if ('complete' in body) row.complete = body.complete ? 1 : 0
  if ('note' in body) row.note = String(body.note || '')
  row.updated_at = now()
  const sets = Object.keys(row).filter((k) => k !== 'date').map((k) => `${k} = excluded.${k}`).join(', ')
  await insertRow('meal_checkins', row, `ON CONFLICT (date) DO UPDATE SET ${sets}`)
  return getDay(date)
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)

/** Weekly averages. Only days you finished logging count; empty days are never zero. */
export async function getHistory(to, weeks = 3) {
  requireDate(to)
  const monday = addDays(to, -((weekdayOf(to) + 6) % 7))
  const { days } = await getDays(addDays(monday, -7 * (weeks - 1)), to)
  const out = []
  for (let w = 0; w < weeks; w++) {
    const start = addDays(monday, -7 * (weeks - 1 - w))
    const list = days.filter((d) => d.date >= start && d.date <= addDays(start, 6))
    const full = list.filter((d) => d.logging === 'complete')
    const values = (k) => list.map((d) => d.checkin?.[k]).filter((v) => v != null)
    out.push({
      start, days: list.length, complete: full.length,
      incomplete: list.filter((d) => d.logging === 'incomplete').length,
      not_logged: list.filter((d) => d.logging === 'none').length,
      kcal: mean(full.map((d) => d.totals.eaten.kcal)), protein: mean(full.map((d) => d.totals.eaten.protein)),
      weight_kg: mean(values('weight_kg')), waist_cm: mean(values('waist_cm')), recovery: mean(values('recovery')),
      workouts: list.reduce((a, d) => a + d.gym.filter((g) => g.completed).length, 0),
    })
  }
  return out
}

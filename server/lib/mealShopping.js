import { db } from '../db/index.js'
import { newId, now } from './helpers.js'
import { addDays, insertRow, requireDate } from './mealStore.js'
import { getDays } from './mealDays.js'

const TINY = 1e-6
const ceilTo = (v, step) => Math.ceil(v / step - TINY) * step

/** "1.5 kg", "350 g", "2.3 L", "11 eggs". Rounded up: this is for shopping. */
function amount(qty, food) {
  if (food.unit === 'each') {
    const n = Math.ceil(qty - TINY)
    return `${n}${food.unit_label ? ` ${food.unit_label}${n === 1 ? '' : 's'}` : ''}`
  }
  const [big, small] = food.unit === 'ml' ? ['L', 'ml'] : ['kg', 'g']
  return qty >= 1000 ? `${Number(ceilTo(qty / 1000, 0.1).toFixed(1))} ${big}` : `${Math.round(ceilTo(qty, 5))} ${small}`
}

/** Sum everything still to be eaten between two dates, opening up family pots. */
function gather(days, foods) {
  const need = new Map()
  const oneOff = new Map()
  const add = (food_id, qty) => need.set(food_id, (need.get(food_id) || 0) + qty)
  for (const i of days.flatMap((d) => d.slots.flatMap((s) => s.remaining))) {
    if (i.food_id && foods.has(i.food_id)) add(i.food_id, i.qty)
    else oneOff.set(i.name, (oneOff.get(i.name) || 0) + 1)
  }
  // Cooked pot already in the fridge comes off first; the rest is bought as ingredients.
  for (const [id, qty] of [...need]) {
    const f = foods.get(id)
    if (!f.pot) continue
    need.delete(id)
    const share = Math.max(0, qty - (f.on_hand || 0)) / f.ref_qty
    if (share > 0) for (const i of f.pot.items) if (i.food_id) add(i.food_id, i.qty * share)
  }
  return { need, oneOff: [...oneOff.keys()] }
}

const listKey = (week) => `week:${week}`
const readLinks = async (week) => new Map((await db.prepare('SELECT m.*, t.status, t.completed_at, t.title, t.id AS alive FROM meal_shopping m LEFT JOIN tasks t ON t.id = m.task_id WHERE m.list_key = ?').all(listKey(week))).map((l) => [l.line_key, l]))
const plain = (s) => s.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/s$/, '')

/** Needed, already have, to buy, for one week (from `from` onwards). */
export async function getShopping(week, from = week) {
  requireDate(week)
  requireDate(from)
  const end = addDays(week, 6)
  const { days, lib } = await getDays(from > week ? from : week, end)
  const { need, oneOff } = gather(from > end ? [] : days, lib.foods)
  const links = await readLinks(week)
  const rows = [...need].filter(([, qty]) => qty > TINY).map(([id, needed]) => {
    const f = lib.foods.get(id)
    const have = Math.min(needed, f.on_hand || 0)
    const parts = (f.buy_parts.length ? f.buy_parts : [{ name: f.name, share: 1 }]).map((p) => {
      const line_key = f.buy_parts.length ? `${id}:${p.name}` : id
      const link = links.get(line_key)
      const live = link?.alive ? link : null
      // Ticked off in Shopping counts as bought, unless you've counted your stock since.
      const counted = f.on_hand_at && live?.completed_at && f.on_hand_at > live.completed_at
      const bought = live && !counted ? live.bought + (live.status === 'done' ? live.qty : 0) : 0
      const to_buy = Math.max(0, (needed - have) * p.share - bought)
      const buy = to_buy / f.buy_yield
      const packs = f.pack_qty ? Math.ceil(buy / f.pack_qty - TINY) : null
      const label = to_buy > TINY ? `${f.buy_yield === 1 ? '' : 'about '}${amount(buy, f)}${f.buy_state ? ` ${f.buy_state}` : ''}${packs ? ` (${packs} ${packs === 1 ? 'pack' : 'packs'})` : ''}` : ''
      return { line_key, name: p.name, to_buy: to_buy > TINY ? to_buy : 0, bought, label, on_list: Boolean(live && live.status !== 'done') }
    })
    return {
      food_id: id, name: f.name, state: f.state, unit: f.unit, unit_label: f.unit_label, needed, have, on_hand: f.on_hand,
      to_buy: parts.reduce((a, p) => a + p.to_buy, 0), bought: parts.reduce((a, p) => a + p.bought, 0), parts,
      buy_yield: f.buy_yield, buy_state: f.buy_state, pack_qty: f.pack_qty,
    }
  }).sort((a, b) => a.name.localeCompare(b.name))
  const list = links.get('_list')
  return { week, from: from > week ? from : week, to: end, rows, one_off: oneOff, synced: Boolean(list?.alive), task_id: list?.alive || null }
}

const makeTask = async (fields) => {
  const ts = now()
  const id = newId()
  await insertRow('tasks', { id, status: 'todo', priority: 'normal', recurrence: 'single', notes: '', source: 'meals', created_at: ts, updated_at: ts, ...fields }, '')
  return id
}
const link = (week, line_key, fields) => insertRow('meal_shopping', { list_key: listKey(week), line_key, qty: 0, bought: 0, ...fields },
  'ON CONFLICT (list_key, line_key) DO UPDATE SET task_id = excluded.task_id, qty = excluded.qty, bought = excluded.bought')
const short = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/**
 * Put the missing groceries on the Shopping page as one checklist for the week.
 * It only ever edits lines it created, so running it again just refreshes them.
 */
export async function syncShopping(week, from) {
  const plan = await getShopping(week, from)
  const links = await readLinks(week)
  const wanted = plan.rows.flatMap((r) => r.parts).filter((p) => p.to_buy > 0)
  const out = { added: 0, updated: 0, removed: 0, already_listed: [] }

  let listId = links.get('_list')?.alive
  if (!listId && !wanted.length) return { ...out, shopping: plan }
  if (!listId) {
    listId = await makeTask({ title: `Groceries, ${short(week)} to ${short(plan.to)}`, emoji: '🛒', due_date: plan.from, is_shopping: 1 })
    await link(week, '_list', { task_id: listId })
  }
  const others = await db.prepare("SELECT title FROM tasks WHERE status != 'done' AND id != @id AND (parent_id IS NULL OR parent_id != @id) AND (is_shopping = 1 OR parent_id IN (SELECT id FROM tasks WHERE is_shopping = 1 AND source != 'meals'))").all({ id: listId })
  const listed = new Set(others.map((t) => plain(t.title)))

  let order = links.size
  for (const p of wanted) {
    const old = links.get(p.line_key)
    const title = `${p.name}: ${p.label}`
    if (!old?.alive && listed.has(plain(p.name))) { out.already_listed.push(p.name); continue }
    if (old?.alive) {
      const reopened = old.status === 'done'
      if (old.title !== title || reopened) {
        await db.prepare("UPDATE tasks SET title = ?, status = 'todo', completed_at = NULL, updated_at = ? WHERE id = ?").run(title, now(), old.task_id)
        out.updated++
      }
      await link(week, p.line_key, { task_id: old.task_id, qty: p.to_buy, bought: reopened ? p.bought : old.bought })
    } else {
      const id = await makeTask({ title, parent_id: listId, sort_order: order++ })
      await link(week, p.line_key, { task_id: id, qty: p.to_buy })
      out.added++
    }
  }
  // Lines we added that aren't needed any more. Bought ones stay as history.
  const keep = new Set(wanted.map((p) => p.line_key).concat('_list'))
  for (const [key, l] of links) {
    if (keep.has(key) || !l.alive || l.status === 'done') continue
    await db.prepare('DELETE FROM tasks WHERE id = ?').run(l.task_id)
    await db.prepare('DELETE FROM meal_shopping WHERE list_key = ? AND line_key = ?').run(listKey(week), key)
    out.removed++
  }
  if (out.added || out.updated) await db.prepare("UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = ? WHERE id = ? AND status = 'done'").run(now(), listId)
  return { ...out, shopping: await getShopping(week, from) }
}

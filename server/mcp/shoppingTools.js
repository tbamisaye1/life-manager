import { z } from 'zod'
import { db } from '../db/index.js'
import { now } from '../lib/helpers.js'
import { normalizeDueDate } from '../lib/dueDate.js'
import { filterTasks } from '../lib/taskFilters.js'
import { encodeRecurrenceFields, formatRecurrenceLabel, isRecurring } from '../lib/taskRecurrence.js'

const openShopping = () =>
  db.prepare("SELECT * FROM tasks WHERE is_shopping = 1 AND parent_id IS NULL AND status != 'done' ORDER BY created_at DESC").all()

/** Find one shopping item, set, or item inside a set. Returns { row } or { error }. */
async function findShopping({ id, name }) {
  const from = 'FROM tasks t LEFT JOIN tasks p ON p.id = t.parent_id WHERE (t.is_shopping = 1 OR p.is_shopping = 1)'
  if (id) {
    const row = await db.prepare(`SELECT t.* ${from} AND t.id = ?`).get(id)
    return row ? { row } : { error: { ok: false, message: 'No shopping item with that id.' } }
  }
  const words = (name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return { error: { ok: false, message: 'Pass id or name.' } }
  const rows = await db
    .prepare(`SELECT t.*, p.title AS in_set ${from} AND ${words.map(() => 't.title ILIKE ?').join(' AND ')} ORDER BY (t.status = 'done'), t.updated_at DESC`)
    .all(...words.map((w) => `%${w}%`))
  const exact = rows.filter((r) => r.title.toLowerCase() === name.trim().toLowerCase())
  let hits = exact.length ? exact : rows
  // Things already bought only count when nothing open matches.
  const open = hits.filter((r) => r.status !== 'done' || r.parent_id)
  if (open.length) hits = open
  if (hits.length === 1) return { row: hits[0] }
  return {
    error: hits.length
      ? { ok: false, message: `More than one match for "${name}". Call again with an id.`, matches: hits.map(({ id, title, in_set, due_date }) => ({ id, title, in_set, due_date })) }
      : { ok: false, message: `No shopping item matching "${name}".` },
  }
}

/** Shopping is stored as tasks (is_shopping = 1): dated = buy by, undated = wishlist, repeating = saved set with items as subtasks. */
export function registerShoppingTools(server, { insertTaskRow, completeTask, jsonResult }) {
  server.registerTool(
    'add_shopping',
    {
      description:
        'Add things to buy. With due_date: buy by that day (shows with tasks and on the dashboard). Work the date out yourself: "this week" / "end of this week" = the coming Sunday, "next week" = the Sunday after. Without due_date: the wishlist, for things to get eventually. With set: items go into a recurring order that repeats, e.g. set "Walgreens skincare", repeat_every_weeks 4; an existing set with that name gets the items added. Use update_shopping to mark things bought, reschedule or edit them, and remove_shopping to delete.',
      inputSchema: {
        items: z.array(z.string()).min(1).max(50).describe('one entry per thing to buy, e.g. ["USB-C charger", "power bank"]'),
        due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional().describe('YYYY-MM-DD to buy it by, or the next order date for a new set; leave out for the wishlist'),
        notes: z.string().optional().describe('shop, link, size, budget…'),
        set: z.string().optional().describe('name of the recurring set to add these to; created if it does not exist'),
        repeat_every_weeks: z.number().int().min(1).max(52).optional().describe('for a new set; default 4'),
      },
    },
    async ({ items, due_date, notes, set, repeat_every_weeks }) => {
      const titles = items.map((t) => t.trim()).filter(Boolean)
      if (!titles.length) return jsonResult({ ok: false, message: 'Nothing to add.' })
      if (!set?.trim()) {
        const added = []
        for (const title of titles) added.push(await insertTaskRow({ title, due_date, notes, is_shopping: true }))
        return jsonResult({ ok: true, list: due_date ? 'buy by date' : 'wishlist', added })
      }

      const name = set.trim()
      let target = (await openShopping()).find((t) => isRecurring(t.recurrence) && t.title.toLowerCase() === name.toLowerCase())
      const created = !target
      if (created) {
        target = await insertTaskRow({ title: name, due_date, notes, is_shopping: true, emoji: '🔁', recurrence: 'weekly', repeat_every: repeat_every_weeks ?? 4 })
        if (!target.ok) return jsonResult(target)
      }
      const existing = await db.prepare('SELECT title FROM tasks WHERE parent_id = ?').all(target.id)
      const have = new Set(existing.map((c) => c.title.toLowerCase()))
      const added = []
      for (const title of titles) {
        if (have.has(title.toLowerCase())) continue
        have.add(title.toLowerCase())
        const row = await insertTaskRow({ title, parentId: target.id })
        added.push({ id: row.id, title })
      }
      return jsonResult({
        ok: true,
        set: { id: target.id, title: target.title, created, next_order: target.due_date, repeats: formatRecurrenceLabel(target.recurrence) },
        added,
        ...(!created && (due_date || repeat_every_weeks) && { note: 'The set already existed, so its date and schedule were not changed. Use update_task to change them.' }),
      })
    },
  )

  server.registerTool(
    'list_shopping',
    {
      description: 'Everything left to buy: dated items, recurring sets with their items and next order date, and the wishlist. Also the last few things bought.',
      inputSchema: {},
    },
    async () => {
      const open = filterTasks(await openShopping(), 'shopping')
      const children = await db
        .prepare('SELECT c.id, c.title, c.status, c.parent_id FROM tasks c JOIN tasks p ON p.id = c.parent_id WHERE p.is_shopping = 1 ORDER BY c.sort_order, c.created_at')
        .all()
      const slim = (t) => ({
        id: t.id,
        title: t.title,
        due_date: t.due_date,
        notes: t.notes || undefined,
        items: children.filter((c) => c.parent_id === t.id).map(({ id, title, status }) => ({ id, title, ticked: status === 'done' })),
      })
      const sets = open.filter((t) => isRecurring(t.recurrence))
      const once = open.filter((t) => !isRecurring(t.recurrence))
      return jsonResult({
        buy_by_date: once.filter((t) => t.due_date).map(slim),
        sets: sets.map((t) => ({ ...slim(t), repeats: formatRecurrenceLabel(t.recurrence) })),
        wishlist: once.filter((t) => !t.due_date).map(slim),
        recently_bought: await db
          .prepare("SELECT id, title, completed_at FROM tasks WHERE is_shopping = 1 AND parent_id IS NULL AND status = 'done' ORDER BY completed_at DESC LIMIT 8")
          .all(),
      })
    },
  )

  server.registerTool(
    'update_shopping',
    {
      description:
        'Change something on the shopping list, found by id or name (works for wishlist items, dated items, repeat sets, and items inside a set). bought: true ticks it off; on a set it means the order was placed, so its items untick and the next order date is set counting from today. bought: false puts it back.',
      inputSchema: {
        id: z.string().optional(),
        name: z.string().optional().describe('name or part of it, if the id is not known'),
        bought: z.boolean().optional(),
        new_name: z.string().optional(),
        due_date: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}/), z.literal('')]).optional().describe('YYYY-MM-DD; empty string moves it to the wishlist'),
        notes: z.string().optional().describe('replaces the notes: shop, link, size, budget…'),
        repeat_every_weeks: z.number().int().min(1).max(52).optional().describe('change how often a set repeats'),
      },
    },
    async ({ id, name, bought, new_name, due_date, notes, repeat_every_weeks }) => {
      const { row, error } = await findShopping({ id, name })
      if (error) return jsonResult(error)
      const repeats = isRecurring(row.recurrence)
      if (row.parent_id && (due_date !== undefined || repeat_every_weeks)) {
        return jsonResult({ ok: false, message: `"${row.title}" is inside a set. Dates and repeats belong to the set.` })
      }
      if (repeat_every_weeks && !repeats) {
        return jsonResult({ ok: false, message: `"${row.title}" is a single item, not a repeat set. Use add_shopping with set to make one.` })
      }
      if (repeats && due_date === '') return jsonResult({ ok: false, message: 'A repeat set needs a date. Give it a new one instead.' })

      const patch = {}
      if (new_name?.trim()) patch.title = new_name.trim()
      if (due_date !== undefined) patch.due_date = normalizeDueDate(due_date)
      if (notes !== undefined) patch.notes = notes
      if (repeat_every_weeks) patch.recurrence = encodeRecurrenceFields('weekly', undefined, { interval: repeat_every_weeks })
      if (bought === false) Object.assign(patch, { status: 'todo', completed_at: null })
      const keys = Object.keys(patch)
      if (!keys.length && !bought) return jsonResult({ ok: false, message: 'Nothing to update.' })
      if (keys.length) {
        await db
          .prepare(`UPDATE tasks SET ${keys.map((k) => `${k} = @${k}`).join(', ')}, updated_at = @ts WHERE id = @id`)
          .run({ ...patch, id: row.id, ts: now() })
      }
      const done = bought ? await completeTask({ ...row, ...patch }) : null
      return jsonResult({
        ok: true,
        id: row.id,
        title: patch.title || row.title,
        due_date: done?.due_date ?? (patch.due_date === undefined ? row.due_date : patch.due_date),
        ...(repeats && { repeats: formatRecurrenceLabel(patch.recurrence || row.recurrence) }),
        ...(bought && { result: done.rolled ? 'ordered, moved to the next order date' : 'ticked off' }),
      })
    },
  )

  server.registerTool(
    'remove_shopping',
    {
      description:
        'Delete something from the shopping list for good, by id or name. Deleting a repeat set deletes its items too. If it was bought, use update_shopping with bought: true instead.',
      inputSchema: { id: z.string().optional(), name: z.string().optional() },
    },
    async ({ id, name }) => {
      const { row, error } = await findShopping({ id, name })
      if (error) return jsonResult(error)
      await db.prepare('DELETE FROM tasks WHERE id = ?').run(row.id)
      return jsonResult({ ok: true, removed: row.title })
    },
  )
}

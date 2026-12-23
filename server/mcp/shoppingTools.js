import { z } from 'zod'
import { db } from '../db/index.js'
import { filterTasks } from '../lib/taskFilters.js'
import { formatRecurrenceLabel, isRecurring } from '../lib/taskRecurrence.js'

const openShopping = () =>
  db.prepare("SELECT * FROM tasks WHERE is_shopping = 1 AND parent_id IS NULL AND status != 'done' ORDER BY created_at DESC").all()

/** Shopping is stored as tasks (is_shopping = 1): dated = buy by, undated = wishlist, repeating = saved set with items as subtasks. */
export function registerShoppingTools(server, { insertTaskRow, jsonResult }) {
  server.registerTool(
    'add_shopping',
    {
      description:
        'Add things to buy. With due_date: buy by that day (shows with tasks and on the dashboard). Work the date out yourself: "this week" / "end of this week" = the coming Sunday, "next week" = the Sunday after. Without due_date: the wishlist, for things to get eventually. With set: items go into a recurring order that repeats, e.g. set "Walgreens skincare", repeat_every_weeks 4; an existing set with that name gets the items added. To buy, change or remove something use complete_task, update_task or delete_task with the id. Completing a set means it was ordered: it unticks its items and moves to the next order date, counted from today.',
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
      description: 'Everything left to buy: dated items, recurring sets with their items and next order date, and the wishlist.',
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
      })
    },
  )
}

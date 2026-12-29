/**
 * Daily: a task whose checklist starts again every day.
 *
 * It is an ordinary task (is_daily = 1) with ordinary subtasks, so every client
 * and MCP tool can read and tick it. The repeat rule on the task or on one item
 * says which weekdays it applies to, when it ends, and which dates are days off.
 *
 * `daily_day` is the date the current ticks belong to. When that date has passed,
 * refreshDaily() files the ticks in daily_log and clears them, so nothing is
 * ever carried over as overdue.
 */
import { db } from '../db/index.js'
import { END_OF_DAY_TIME } from './dueDate.js'
import { now } from './helpers.js'
import { addDays, fail, requireDate, weekdayOf } from './mealStore.js'
import { parseRecurrence, serializeRecurrence } from './taskRecurrence.js'

export const HISTORY_DAYS = 28
const MAX_CATCH_UP = 60 // days filed as missed after a long gap

const isDone = (t) => t.status === 'done'

/** Today's date where the user is. The phone keeps home_timezone up to date. */
async function currentDay() {
  const tz = (await db.prepare("SELECT value FROM app_settings WHERE key = 'home_timezone'").get())?.value || 'Europe/London'
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

/** Part of the routine on that date, whether or not it was then taken off. */
function isScheduled(recurrence, day) {
  const { weekdays, until } = parseRecurrence(recurrence)
  return !(until && day > until) && !(weekdays && !weekdays.includes(weekdayOf(day)))
}
const isOff = (recurrence, day) => Boolean(parseRecurrence(recurrence).exclude?.includes(day))
const isPlanned = (recurrence, day) => isScheduled(recurrence, day) && !isOff(recurrence, day)

function nextPlannedDay(recurrence, from) {
  for (let n = 0, day = from; n < 400; n++, day = addDays(day, 1)) if (isPlanned(recurrence, day)) return day
  return null
}

const loadLists = async () => {
  const rows = await db
    .prepare('SELECT * FROM tasks WHERE is_daily = 1 OR parent_id IN (SELECT id FROM tasks WHERE is_daily = 1) ORDER BY sort_order, created_at')
    .all()
  // A daily task with no checklist is its own single item.
  return rows.filter((t) => Number(t.is_daily) === 1).map((task) => {
    const kids = rows.filter((t) => t.parent_id === task.id)
    return { task, kids, items: kids.length ? kids : [task] }
  })
}

/** File the finished day (and any days nobody opened the app), then clear the ticks. */
async function rollOver({ task, items }, today) {
  const rows = []
  const from = addDays(today, -MAX_CATCH_UP)
  for (let day = task.daily_day > from ? task.daily_day : from; day < today; day = addDays(day, 1)) {
    if (!isScheduled(task.recurrence, day)) continue
    for (const i of items) if (i === task || isScheduled(i.recurrence, day)) rows.push({ date: day, item_id: i.id, title: i.title })
  }
  // One statement, so two requests just after midnight can't both clear the list.
  await db.prepare(`
    WITH moved AS (
      UPDATE tasks SET daily_day = @today, status = 'todo', completed_at = NULL, updated_at = @ts
      WHERE id = @id AND daily_day = @old RETURNING id
    ), filed AS (
      INSERT INTO daily_log (date, item_id, list_id, title, done)
      SELECT r.date, r.item_id, moved.id, r.title, CASE WHEN r.date = @old AND t.status = 'done' THEN 1 ELSE 0 END
      FROM moved CROSS JOIN json_to_recordset(CAST(@rows AS json)) AS r(date text, item_id text, title text)
      LEFT JOIN tasks t ON t.id = r.item_id
      ON CONFLICT DO NOTHING
    )
    UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = @ts
    WHERE parent_id IN (SELECT id FROM moved) AND status != 'todo'`)
    .run({ id: task.id, old: task.daily_day, today, ts: now(), rows: JSON.stringify(rows) })
}

/** Keep the task itself in step with its checklist: due today, done once every item is. */
async function syncTask({ task, kids }, today) {
  const rule = parseRecurrence(task.recurrence)
  const recurrence = serializeRecurrence({ ...rule, frequency: 'daily', interval: null })
  const next = nextPlannedDay(recurrence, today)
  const planned = kids.filter((k) => isPlanned(k.recurrence, today))
  let status = task.status
  if (!next) status = 'done' // past its end date
  else if (kids.length) status = next === today && planned.length && planned.every(isDone) ? 'done' : 'todo'
  const due = next ? `${next}T${task.due_date?.slice(11) || END_OF_DAY_TIME}` : task.due_date
  if (status === task.status && due === task.due_date && recurrence === task.recurrence) return
  await db
    .prepare('UPDATE tasks SET status = @status, completed_at = @completed, due_date = @due, recurrence = @recurrence, updated_at = @ts WHERE id = @id')
    .run({ id: task.id, status, completed: isDone({ status }) ? task.completed_at || now() : null, due, recurrence, ts: now() })
}

/** Bring every daily list up to date. Runs before anything reads or changes tasks. */
export async function refreshDaily() {
  let lists = await loadLists()
  if (!lists.length) return
  const today = await currentDay()
  await db.prepare('UPDATE tasks SET daily_day = @today WHERE is_daily = 1 AND daily_day IS NULL').run({ today })
  const stale = lists.filter(({ task }) => task.daily_day && task.daily_day < today)
  if (stale.length) {
    for (const list of stale) await rollOver(list, today)
    lists = await loadLists()
  }
  // After flying west the clock can fall behind the list; the list keeps its day.
  for (const list of lists) await syncTask(list, list.task.daily_day || today)
}

/** Express: keep daily tasks current, without ever blocking the rest of the app. */
export async function dailyMiddleware(_req, _res, next) {
  await refreshDaily().catch((err) => console.error('[daily]', err.message))
  next()
}

/** Ticking or unticking the task itself does the same to today's checklist. */
export async function cascadeDaily(task, status) {
  if (Number(task.is_daily) !== 1) return
  const [row, kids] = await Promise.all([
    db.prepare('SELECT daily_day FROM tasks WHERE id = ?').get(task.id),
    db.prepare('SELECT id, status, recurrence FROM tasks WHERE parent_id = ?').all(task.id),
  ])
  const next = isDone({ status }) ? 'done' : 'todo'
  for (const k of kids) {
    if (k.status === next || (next === 'done' && !isPlanned(k.recurrence, row.daily_day))) continue
    await db.prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?').run(next, next === 'done' ? now() : null, now(), k.id)
  }
}

// ─── Reading ─────────────────────────────────────────────────────────────────

const ruleOut = (recurrence) => {
  const { weekdays, until, exclude } = parseRecurrence(recurrence)
  return { weekdays: weekdays || [], until, days_off: exclude || [] }
}

function listOut({ task, kids, items }) {
  const day = task.daily_day
  const on = isPlanned(task.recurrence, day)
  const out = items.map((i) => ({
    id: i.id, title: i.title, notes: i.notes || '', done: isDone(i), sort_order: i.sort_order,
    ...(i === task ? { weekdays: [], days_off: [], today: on } : { ...ruleOut(i.recurrence), today: on && isPlanned(i.recurrence, day) }),
    off: i !== task && isOff(i.recurrence, day),
  }))
  const planned = out.filter((i) => i.today)
  return {
    id: task.id, title: task.title, ...ruleOut(task.recurrence), day,
    single: !kids.length, on, off: isOff(task.recurrence, day), next_day: on ? day : nextPlannedDay(task.recurrence, day),
    items: out, done: planned.filter((i) => i.done).length, total: planned.length,
  }
}

const share = (list, get) => (list.length ? list.reduce((a, x) => a + get(x), 0) / list.length : null)

/** Everything the Daily card and page show: today's lists, then the last four weeks. */
export async function getDaily() {
  await refreshDaily()
  const lists = await loadLists()
  const today = lists.map((l) => l.task.daily_day).sort().at(-1) || (await currentDay())
  const from = addDays(today, -HISTORY_DAYS)
  const log = lists.length ? await db.prepare('SELECT * FROM daily_log WHERE date >= ? AND date < ? ORDER BY date').all(from, today) : []

  const rules = new Map(lists.flatMap(({ task, kids }) => [task, ...kids]).map((t) => [t.id, t.recurrence]))
  const order = new Map(lists.flatMap((l) => l.items).map((i, n) => [i.id, n]))
  const live = log.filter((r) => rules.has(r.list_id)) // a deleted list takes its history with it
  const counted = live.filter((r) => !isOff(rules.get(r.list_id), r.date) && !isOff(rules.get(r.item_id), r.date))
  const days = Array.from({ length: HISTORY_DAYS }, (_, n) => {
    const date = addDays(from, n)
    const items = counted.filter((r) => r.date === date)
      .sort((a, b) => (order.get(a.item_id) ?? 999) - (order.get(b.item_id) ?? 999))
      .map((r) => ({ id: r.item_id, title: r.title, done: r.done === 1 }))
    return { date, tracked: live.some((r) => r.date === date), off: !items.length && live.some((r) => r.date === date), items, done: items.filter((i) => i.done).length, total: items.length }
  })
  const full = days.filter((d) => d.total)
  return {
    day: today,
    lists: lists.map(listOut),
    days,
    average: { days: full.length, share: share(full, (d) => d.done / d.total), done: share(full, (d) => d.done), total: share(full, (d) => d.total) },
    items: lists.flatMap((l) => l.items).map((i) => {
      const rows = counted.filter((r) => r.item_id === i.id)
      return { id: i.id, title: i.title, done: rows.filter((r) => r.done === 1).length, total: rows.length }
    }),
  }
}

/** Short form for get_today, so an assistant sees the ids it needs to tick things off. */
export async function dailySummary() {
  return (await loadLists()).map(listOut).map(({ id, title, day, on, off, items, done, total }) => ({
    id, title, day, day_off: off, scheduled_today: on, done, total,
    items: items.filter((i) => i.today).map(({ id: item_id, title: t, done: d, notes }) => ({ id: item_id, title: t, done: d, notes })),
  }))
}

// ─── Changing ────────────────────────────────────────────────────────────────

async function requireDaily(id) {
  const row = await db
    .prepare('SELECT * FROM tasks WHERE id = @id AND (is_daily = 1 OR parent_id IN (SELECT id FROM tasks WHERE is_daily = 1))')
    .get({ id })
  if (!row) throw fail("That isn't on your Daily any more", 404, 'NOT_FOUND')
  return row
}

/** Which days a list or one item applies to: weekdays, end date, and single days off. */
export async function setDailyRule(id, { weekdays, until, off, on }) {
  const { recurrence } = await requireDaily(id)
  const rule = { ...parseRecurrence(recurrence), frequency: 'daily', interval: null }
  if (weekdays !== undefined) {
    if (!Array.isArray(weekdays) || weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw fail('Unknown weekday')
    rule.weekdays = new Set(weekdays).size === 7 ? null : weekdays
  }
  if (until !== undefined) rule.until = until ? requireDate(until) : null
  if (off) rule.exclude = [...(rule.exclude || []), requireDate(off)]
  if (on) rule.exclude = (rule.exclude || []).filter((d) => d !== requireDate(on))
  await db.prepare('UPDATE tasks SET recurrence = ?, updated_at = ? WHERE id = ?').run(serializeRecurrence(rule), now(), id)
  return getDaily()
}

/** Correct a past day. */
export async function setDailyLog({ date, item_id: itemId, done }) {
  const row = await db.prepare('UPDATE daily_log SET done = ? WHERE date = ? AND item_id = ? RETURNING date').get(done ? 1 : 0, requireDate(date), String(itemId || ''))
  if (!row) throw fail("That day isn't in your history", 404, 'NOT_FOUND')
  return getDaily()
}

export async function reorderDaily(listId, ids) {
  await requireDaily(listId)
  if (!Array.isArray(ids)) throw fail('ids must be a list')
  await Promise.all(ids.map((id, n) => db.prepare('UPDATE tasks SET sort_order = ?, updated_at = ? WHERE id = ? AND parent_id = ?').run(n, now(), String(id), listId)))
  return getDaily()
}

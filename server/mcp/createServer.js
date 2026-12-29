/**
 * Life Manager remote MCP server (Streamable HTTP).
 *
 * Claude.ai / Cowork / Desktop custom connectors talk to this over HTTPS.
 * Each request gets a fresh McpServer (stateless) — required on Vercel where
 * instances don't share in-memory sessions.
 *
 * Protocol shape (interview version):
 *   Host (Claude)  --JSON-RPC over HTTPS-->  MCP Server (us)
 *   Host lists tools via tools/list, then calls tools/call with args.
 *   We return structured text content Claude can read and act on.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { db } from '../db/index.js'
import { newId, now, localDateStr } from '../lib/helpers.js'
import { DUE_SORT_KEY_T, normalizeDueDate } from '../lib/dueDate.js'
import { nextReading } from '../lib/reading.js'
import { matchesFilter } from '../lib/taskFilters.js'
import { alignDue, encodeRecurrenceFields, isRecurring } from '../lib/taskRecurrence.js'
import { rollRecurringTask } from '../lib/taskRoll.js'
import { cascadeDaily, dailySummary } from '../lib/daily.js'
import { registerGymTools } from './gymTools.js'
import { registerMealLibraryTools } from './mealLibraryTools.js'
import { registerMealTools } from './mealTools.js'
import { registerReadingTools } from './readingTools.js'
import { registerShoppingTools } from './shoppingTools.js'

const recurrenceEnum = z.enum(['single', 'daily', 'weekly', 'monthly', 'yearly'])
/** 0=Sun .. 6=Sat, same as calendar events. Also accepts mon/tue/… strings via encode. */
const daysOfWeekSchema = z
  .array(z.union([z.number().int().min(0).max(6), z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])]))
  .optional()
  .describe('0=Sun..6=Sat (or sun/mon/…). Use with weekly/daily for e.g. Mon/Fri/Sat/Sun = [1,5,6,0]')
const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
/** End date + skipped dates for repeating tasks. */
const repeatLimitFields = {
  repeat_until: z
    .union([daySchema, z.literal('')])
    .optional()
    .describe('YYYY-MM-DD, last day a repeating task can fall on (inclusive); empty string removes the end date'),
  // Clients holding an older tool schema send arrays as text, so accept that too.
  repeat_every: z.number().int().min(1).max(52).optional().describe('repeat every N days/weeks/months, e.g. recurrence weekly + repeat_every 4 = every 4 weeks. Not combined with days_of_week'),
  skip_dates: z
    .preprocess((v) => (typeof v === 'string' ? v.split(/[\s,"[\]]+/).filter(Boolean) : v), z.array(daySchema).optional())
    .optional()
    .describe('YYYY-MM-DD dates a repeating task skips, e.g. holidays. Replaces the whole list; [] clears it'),
}

// Qualify with t. — JOINs make bare `id` ambiguous.
const TASK_COLS = `t.id, t.title, t.status, t.emoji, t.due_date, t.priority, t.recurrence, t.project_id, t.notes, t.is_homework, t.is_exam, t.is_shopping, t.is_daily, t.parent_id, t.sort_order, t.completed_at,
  (SELECT COUNT(*)::int FROM tasks c WHERE c.parent_id = t.id) AS subtask_total,
  (SELECT COUNT(*)::int FROM tasks c WHERE c.parent_id = t.id AND c.status = 'done') AS subtask_done`
const TASK_COLS_PLAIN = `id, title, status, emoji, due_date, priority, recurrence, project_id, notes, is_homework, is_exam, is_shopping, is_daily, parent_id, sort_order, completed_at`

export function jsonResult(data) {
  return {
    content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }],
  }
}

function homeworkFlag(v) {
  return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0
}

function examFlag(v) {
  return v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0
}

async function resolveProjectId(project) {
  if (!project?.trim()) return null
  const q = project.trim()
  const row = await db
    .prepare(
      `SELECT id FROM projects WHERE archived = 0 AND (short_code ILIKE ? OR name ILIKE ?) ORDER BY updated_at DESC LIMIT 1`,
    )
    .get(q, q)
  if (row) return row.id
  const fuzzy = await db
    .prepare(
      `SELECT id FROM projects WHERE archived = 0 AND (short_code ILIKE ? OR name ILIKE ?) ORDER BY updated_at DESC LIMIT 1`,
    )
    .get(`%${q}%`, `%${q}%`)
  return fuzzy?.id || null
}

async function findTaskByTitle(title, openOnly = false, { topLevelOnly = true } = {}) {
  const words = title.trim().split(/\s+/).filter(Boolean).slice(0, 6)
  const clause = words.map(() => 'title ILIKE ?').join(' AND ') || 'title ILIKE ?'
  const params = words.length ? words.map((w) => `%${w}%`) : [`%${title}%`]
  const guards = []
  if (openOnly) guards.push("status != 'done'")
  if (topLevelOnly) guards.push('parent_id IS NULL')
  const guard = guards.length ? `${guards.join(' AND ')} AND ` : ''
  return db
    .prepare(`SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE ${guard}${clause} ORDER BY created_at DESC LIMIT 1`)
    .get(...params)
}

async function nextSubtaskSort(parentId) {
  const max = (
    await db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) m FROM tasks WHERE parent_id IS NOT DISTINCT FROM @p')
      .get({ p: parentId })
  ).m
  return max + 1
}

export async function insertTaskRow({
  title,
  due_date,
  priority,
  projectId,
  notes,
  is_homework,
  is_exam,
  is_shopping,
  is_daily,
  recurrence,
  days_of_week,
  repeat_until,
  repeat_every,
  skip_dates,
  emoji,
  parentId,
  source = 'mcp',
}) {
  const ts = now()
  const id = newId()
  const parent = parentId
    ? await db.prepare('SELECT id, parent_id, project_id FROM tasks WHERE id = ?').get(parentId)
    : null
  if (parentId && !parent) return { ok: false, message: 'Parent task not found.' }
  if (parent?.parent_id) return { ok: false, message: 'Subtasks cannot have their own subtasks (one level only).' }

  const exam = parent ? 0 : examFlag(is_exam)
  const hw = parent ? 0 : homeworkFlag(is_homework)
  const shopping = parent || !is_shopping ? 0 : 1
  const recurrenceValue = parent ? 'single' : encodeRecurrenceFields(is_daily ? 'daily' : recurrence || 'single', days_of_week, { until: repeat_until, exclude: skip_dates, interval: repeat_every })
  if ((repeat_until || repeat_every > 1 || skip_dates?.length) && !isRecurring(recurrenceValue)) {
    return { ok: false, message: 'repeat_until, repeat_every and skip_dates need a repeating top-level task. Set recurrence (e.g. daily).' }
  }
  const due = alignDue(normalizeDueDate(due_date), recurrenceValue)
  const sortOrder = parent ? await nextSubtaskSort(parent.id) : 0
  const pid = projectId || parent?.project_id || null

  await db
    .prepare(
      `INSERT INTO tasks (id,title,status,emoji,due_date,priority,recurrence,project_id,notes,is_homework,is_exam,is_shopping,is_daily,parent_id,sort_order,source,created_at,updated_at)
       VALUES (@id,@title,'todo',@emoji,@due,@priority,@recurrence,@pid,@notes,@hw,@exam,@shopping,@daily,@parent_id,@sort_order,@source,@ts,@ts)`,
    )
    .run({
      id,
      title: title.trim(),
      emoji: emoji || (parent ? null : exam ? '📝' : hw ? '📚' : shopping ? '🛒' : '📌'),
      due,
      priority: priority || 'normal',
      recurrence: recurrenceValue,
      pid,
      notes: notes || '',
      hw,
      exam,
      shopping,
      daily: is_daily && !parent ? 1 : 0,
      parent_id: parent?.id || null,
      sort_order: sortOrder,
      source,
      ts,
    })
  return {
    ok: true,
    id,
    title: title.trim(),
    due_date: due,
    recurrence: recurrenceValue,
    is_homework: !!hw,
    is_exam: !!exam,
    is_shopping: !!shopping,
    parent_id: parent?.id || null,
  }
}

/** Mark done, or roll a repeating task (or shopping set) on to its next date. */
export async function completeTask(task) {
  const ts = now()
  const nextDue = task.parent_id ? null : await rollRecurringTask(task)
  if (nextDue) {
    await db
      .prepare(`UPDATE tasks SET status = 'todo', due_date = @due, completed_at = NULL, updated_at = @ts WHERE id = @id`)
      .run({ id: task.id, due: nextDue, ts })
    return { ok: true, id: task.id, title: task.title, rolled: true, due_date: nextDue }
  }
  await db
    .prepare(`UPDATE tasks SET status = 'done', completed_at = @ts, updated_at = @ts WHERE id = @id`)
    .run({ id: task.id, ts })
  return { ok: true, id: task.id, title: task.title }
}

/** Build a fresh McpServer with Life Manager tools registered. */
export function createLifeManagerMcpServer() {
  const server = new McpServer({
    name: 'life-manager',
    version: '1.0.0',
  })

  server.registerTool(
    'get_today',
    {
      description:
        'Snapshot of today: overdue tasks, due tonight, homework tonight/week, exams tonight/week/upcoming, due this week, today\'s events, dated shopping, the next few things to read, and the Daily checklist (resets every day; tick an item with complete_task and its id). Prefer this for "what do I have tonight / this week / what exams are coming?".',
      inputSchema: {},
    },
    async () => {
      const today = localDateStr()
      const rows = await db
        .prepare(
          `SELECT ${TASK_COLS}, p.short_code AS project_code
           FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
           WHERE t.parent_id IS NULL AND t.status != 'done' ORDER BY (t.due_date IS NULL), ${DUE_SORT_KEY_T}`,
        )
        .all()
      const events = await db
        .prepare(
          `SELECT id, title, start, "end", all_day, location FROM events WHERE substr(start,1,10) = ? ORDER BY all_day DESC, start`,
        )
        .all(today)

      const overdue = rows.filter((t) => matchesFilter(t, 'overdue'))
      const tonight = rows.filter((t) => matchesFilter(t, 'tonight'))
      const week = rows.filter((t) => matchesFilter(t, 'week'))
      const homeworkTonight = rows.filter((t) => matchesFilter(t, 'homework_tonight'))
      const homeworkWeek = rows.filter((t) => matchesFilter(t, 'homework_week'))
      const examsTonight = rows.filter((t) => matchesFilter(t, 'exam_tonight'))
      const examsWeek = rows.filter((t) => matchesFilter(t, 'exam_week'))
      const examsUpcoming = rows.filter((t) => matchesFilter(t, 'exam_upcoming'))

      const reading = await nextReading(3)

      return jsonResult({
        date: today,
        overdue,
        tonight,
        due_this_week: week,
        homework_tonight: homeworkTonight,
        homework_this_week: homeworkWeek,
        exams_tonight: examsTonight,
        exams_this_week: examsWeek,
        exams_upcoming: examsUpcoming,
        events,
        daily: await dailySummary(),
        shopping_dated: rows.filter((t) => t.due_date && matchesFilter(t, 'shopping')),
        reading,
        counts: {
          overdue: overdue.length,
          tonight: tonight.length,
          due_this_week: week.length,
          homework_tonight: homeworkTonight.length,
          homework_this_week: homeworkWeek.length,
          exams_tonight: examsTonight.length,
          exams_this_week: examsWeek.length,
          exams_upcoming: examsUpcoming.length,
          events: events.length,
        },
      })
    },
  )

  server.registerTool(
    'list_tasks',
    {
      description:
        'List top-level tasks with a filter (subtasks are nested under parents; use list_subtasks). Filters: open, done, all, overdue, tonight, week, homework, homework_tonight, homework_week, exam, exam_tonight, exam_week, exam_upcoming, exam_overdue, shopping. Undated shopping (the wishlist) only shows under shopping; list_shopping gives the full shopping picture.',
      inputSchema: {
        filter: z
          .enum([
            'open',
            'done',
            'all',
            'overdue',
            'tonight',
            'today',
            'week',
            'homework',
            'homework_tonight',
            'homework_week',
            'exam',
            'exams',
            'exam_tonight',
            'exam_week',
            'exam_upcoming',
            'exam_overdue',
            'shopping',
          ])
          .optional()
          .describe('defaults to open'),
        limit: z.number().int().min(1).max(100).optional().describe('max rows, default 40'),
        include_subtasks: z.boolean().optional().describe('if true, include child tasks in the flat list (default false)'),
      },
    },
    async ({ filter = 'open', limit = 40, include_subtasks = false }) => {
      const rows = await db
        .prepare(
          `SELECT ${TASK_COLS}, p.short_code AS project_code
           FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
           ${include_subtasks ? '' : 'WHERE t.parent_id IS NULL'}
           ORDER BY (t.due_date IS NULL), ${DUE_SORT_KEY_T}, t.sort_order`,
        )
        .all()
      const tasks = rows.filter((t) => matchesFilter(t, filter)).slice(0, limit)
      return jsonResult({ filter, count: tasks.length, tasks })
    },
  )

  server.registerTool(
    'create_task',
    {
      description:
        'Create a task. Optional subtasks[] creates checklist children in one call (e.g. parent "CS PSET 3" + subtasks ["email teacher", "office hours", "hand in"]). Or pass parent_id / parent_title to add a single child under an existing task. Set is_homework=true for school assignments. Set is_exam=true for midterms/finals. For repeating tasks use recurrence plus optional days_of_week, repeat_until (end date) and skip_dates (dates to miss): make ONE repeating task, not one per day. For things to buy, use add_shopping instead.',
      inputSchema: {
        title: z.string(),
        due_date: z.string().optional().describe('YYYY-MM-DD or local datetime YYYY-MM-DDTHH:mm (date-only defaults to 11:00 PM)'),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
        project: z.string().optional().describe('project name or short_code'),
        notes: z.string().optional(),
        is_homework: z.boolean().optional(),
        is_exam: z.boolean().optional(),
        is_shopping: z.boolean().optional(),
        is_daily: z.boolean().optional().describe('a Daily list: its subtasks reset every day and are never overdue'),
        recurrence: recurrenceEnum.optional(),
        days_of_week: daysOfWeekSchema,
        ...repeatLimitFields,
        emoji: z.string().optional(),
        parent_id: z.string().optional().describe('create as a subtask of this task id'),
        parent_title: z.string().optional().describe('create as a subtask under a parent found by title fragment'),
        subtasks: z
          .array(z.string())
          .optional()
          .describe('titles of subtasks to create under this new parent (ignored when parent_id/parent_title is set)'),
      },
    },
    async ({
      title,
      due_date,
      priority,
      project,
      notes,
      is_homework,
      is_exam,
      is_shopping,
      is_daily,
      recurrence,
      days_of_week,
      repeat_until,
      repeat_every,
      skip_dates,
      emoji,
      parent_id,
      parent_title,
      subtasks,
    }) => {
      let parentId = parent_id || null
      if (!parentId && parent_title) {
        const parent = await findTaskByTitle(parent_title, false, { topLevelOnly: true })
        if (!parent) return jsonResult({ ok: false, message: `Parent task not found for "${parent_title}".` })
        parentId = parent.id
      }

      const projectId = await resolveProjectId(project)
      const created = await insertTaskRow({
        title,
        due_date,
        priority,
        projectId,
        notes,
        is_homework,
        is_exam,
        is_shopping,
        is_daily,
        recurrence,
        days_of_week,
        repeat_until,
        repeat_every,
        skip_dates,
        emoji,
        parentId,
      })
      if (!created.ok) return jsonResult(created)

      const children = []
      if (!parentId && Array.isArray(subtasks) && subtasks.length) {
        for (const raw of subtasks) {
          const st = String(raw || '').trim()
          if (!st) continue
          const child = await insertTaskRow({ title: st, parentId: created.id })
          if (child.ok) children.push({ id: child.id, title: child.title })
        }
      }

      return jsonResult({
        ...created,
        subtasks: children,
        subtask_count: children.length,
      })
    },
  )

  server.registerTool(
    'list_subtasks',
    {
      description:
        'List checklist subtasks under a parent task (by id or title fragment). Use after create_task with subtasks, or when checking progress on a multi-step assignment.',
      inputSchema: {
        parent_id: z.string().optional(),
        parent_title: z.string().optional().describe('title fragment of the parent task'),
      },
    },
    async ({ parent_id, parent_title }) => {
      let parent = null
      if (parent_id) parent = await db.prepare(`SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE id = ?`).get(parent_id)
      else if (parent_title) parent = await findTaskByTitle(parent_title, false, { topLevelOnly: true })
      if (!parent) return jsonResult({ ok: false, message: 'Parent task not found. Pass parent_id or parent_title.' })
      const subtasks = await db
        .prepare(
          `SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE parent_id = ? ORDER BY sort_order ASC, created_at ASC`,
        )
        .all(parent.id)
      const done = subtasks.filter((t) => t.status === 'done').length
      return jsonResult({
        ok: true,
        parent: { id: parent.id, title: parent.title, status: parent.status },
        count: subtasks.length,
        done,
        subtasks,
      })
    },
  )

  server.registerTool(
    'update_task',
    {
      description:
        'Update a task found by title fragment (or by id). Can rename, change due date, priority, notes, homework/exam/shopping flags, status, project, recurrence, days_of_week, repeat_until (end date), repeat_every or skip_dates. An empty due_date clears it (moves shopping to the wishlist). Setting recurrence replaces the whole repeat rule; the others change only that part.',
      inputSchema: {
        title: z.string().optional().describe('title fragment to find the task'),
        id: z.string().optional().describe('task id if known'),
        new_title: z.string().optional(),
        due_date: z.string().optional(),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
        status: z.enum(['todo', 'doing', 'done']).optional(),
        notes: z.string().optional(),
        is_homework: z.boolean().optional(),
        is_exam: z.boolean().optional(),
        is_shopping: z.boolean().optional(),
        is_daily: z.boolean().optional().describe('a Daily list: its subtasks reset every day and are never overdue'),
        project: z.string().optional().describe('project name/short_code; empty string clears'),
        recurrence: recurrenceEnum.optional(),
        days_of_week: daysOfWeekSchema,
        ...repeatLimitFields,
      },
    },
    async (args) => {
      let task = null
      if (args.id) task = await db.prepare(`SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE id = ?`).get(args.id)
      else if (args.title) task = await findTaskByTitle(args.title, false)
      if (!task) return jsonResult({ ok: false, message: 'Task not found. Pass id or a title fragment.' })

      const sets = []
      const p = { id: task.id, ts: now() }
      if (args.new_title) {
        sets.push('title = @title')
        p.title = args.new_title
      }
      if (args.due_date !== undefined) {
        sets.push('due_date = @due')
        p.due = normalizeDueDate(args.due_date)
      }
      if (args.priority) {
        sets.push('priority = @priority')
        p.priority = args.priority
      }
      if (args.status) {
        sets.push('status = @status')
        p.status = args.status
        if (args.status === 'done') sets.push('completed_at = @ts')
        else sets.push('completed_at = NULL')
        await cascadeDaily(task, args.status)
      }
      if (args.notes !== undefined) {
        sets.push('notes = @notes')
        p.notes = args.notes
      }
      if (args.is_homework !== undefined) {
        sets.push('is_homework = @hw')
        p.hw = homeworkFlag(args.is_homework)
      }
      if (args.is_exam !== undefined) {
        sets.push('is_exam = @exam')
        p.exam = examFlag(args.is_exam)
      }
      if (args.is_shopping !== undefined) {
        sets.push('is_shopping = @shopping')
        p.shopping = args.is_shopping && !task.parent_id ? 1 : 0
      }
      if (args.is_daily !== undefined && !task.parent_id) {
        sets.push('is_daily = @daily')
        p.daily = args.is_daily ? 1 : 0
        if (args.is_daily && !Number(task.is_daily)) sets.push('daily_day = NULL')
      }
      if (args.project !== undefined) {
        sets.push('project_id = @pid')
        p.pid = args.project === '' ? null : await resolveProjectId(args.project)
      }
      if ([args.recurrence, args.days_of_week, args.repeat_until, args.repeat_every, args.skip_dates].some((v) => v !== undefined)) {
        sets.push('recurrence = @recurrence')
        p.recurrence = encodeRecurrenceFields(
          args.recurrence ?? task.recurrence,
          args.days_of_week,
          { until: args.repeat_until, exclude: args.skip_dates, interval: args.repeat_every },
        )
        if ((args.repeat_until || args.repeat_every > 1 || args.skip_dates?.length) && !isRecurring(p.recurrence)) {
          return jsonResult({ ok: false, message: 'That task does not repeat. Set recurrence (e.g. daily) as well.' })
        }
        const due = p.due === undefined ? task.due_date : p.due
        const aligned = alignDue(due, p.recurrence)
        if (aligned !== due) {
          if (p.due === undefined) sets.push('due_date = @due')
          p.due = aligned
        }
      }
      if (!sets.length) return jsonResult({ ok: false, message: 'Nothing to update.' })
      await db.prepare(`UPDATE tasks SET ${sets.join(', ')}, updated_at = @ts WHERE id = @id`).run(p)
      return jsonResult({
        ok: true,
        id: task.id,
        title: args.new_title || task.title,
        recurrence: p.recurrence,
      })
    },
  )

  server.registerTool(
    'complete_task',
    {
      description:
        'Mark an open task done (by title fragment or id). Recurring tasks roll due_date to the next occurrence, untick their subtasks and stay open, until their end date passes.',
      inputSchema: {
        title: z.string().optional(),
        id: z.string().optional(),
      },
    },
    async ({ title, id }) => {
      let task = null
      if (id) task = await db.prepare(`SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE id = ?`).get(id)
      else if (title) task = (await findTaskByTitle(title, true)) || (await findTaskByTitle(title, true, { topLevelOnly: false }))
      if (!task) return jsonResult({ ok: false, message: 'Open task not found.' })
      return jsonResult(await completeTask(task))
    },
  )

  server.registerTool(
    'delete_task',
    {
      description: 'Delete a task by title fragment or id.',
      inputSchema: {
        title: z.string().optional(),
        id: z.string().optional(),
      },
    },
    async ({ title, id }) => {
      let task = null
      if (id) task = await db.prepare(`SELECT ${TASK_COLS_PLAIN} FROM tasks WHERE id = ?`).get(id)
      else if (title) task = await findTaskByTitle(title, false)
      if (!task) return jsonResult({ ok: false, message: 'Task not found.' })
      await db.prepare('DELETE FROM tasks WHERE id = ?').run(task.id)
      return jsonResult({ ok: true, id: task.id, title: task.title })
    },
  )

  server.registerTool(
    'list_projects',
    {
      description: 'List active projects (id, name, short_code) for attaching tasks.',
      inputSchema: {},
    },
    async () => {
      const projects = await db
        .prepare(
          `SELECT id, name, short_code, emoji, color FROM projects WHERE archived = 0 ORDER BY last_worked_at DESC NULLS LAST, name`,
        )
        .all()
      return jsonResult({ count: projects.length, projects })
    },
  )

  server.registerTool(
    'get_schedule',
    {
      description: 'List calendar events for a day (default today).',
      inputSchema: {
        date: z.string().optional().describe('YYYY-MM-DD; omit for today'),
      },
    },
    async ({ date }) => {
      const day = date || localDateStr()
      const events = await db
        .prepare(
          `SELECT id, title, start, "end", all_day, location, notes, flagship, source
           FROM events WHERE substr(start,1,10) = ? ORDER BY all_day DESC, start`,
        )
        .all(day)
      return jsonResult({ date: day, count: events.length, events })
    },
  )

  server.registerTool(
    'search',
    {
      description: 'Quick text search across tasks (including shopping), events, the reading list, gym exercises, and routines by title/name fragment.',
      inputSchema: {
        query: z.string().describe('search text'),
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    async ({ query, limit = 20 }) => {
      const q = `%${query.trim()}%`
      const tasks = await db
        .prepare(
          `SELECT id, title, status, due_date, is_homework, is_shopping FROM tasks WHERE title ILIKE ? OR notes ILIKE ? ORDER BY updated_at DESC LIMIT ?`,
        )
        .all(q, q, limit)
      const events = await db
        .prepare(
          `SELECT id, title, start, "end" FROM events WHERE title ILIKE ? OR notes ILIKE ? ORDER BY start DESC LIMIT ?`,
        )
        .all(q, q, limit)
      const exercises = await db
        .prepare(
          `SELECT id, name, category, unit, muscle_group FROM gym_exercises
           WHERE archived = 0 AND (name ILIKE ? OR notes ILIKE ? OR muscle_group ILIKE ?)
           ORDER BY name LIMIT ?`,
        )
        .all(q, q, q, limit)
      const routines = await db
        .prepare(
          `SELECT id, name, weekday, emoji FROM gym_routines WHERE name ILIKE ? OR notes ILIKE ? ORDER BY name LIMIT ?`,
        )
        .all(q, q, limit)
      const reading = await db
        .prepare(
          `SELECT id, title, url, source, minutes, topic, read_at FROM reading_items
           WHERE title ILIKE ? OR why ILIKE ? OR topic ILIKE ? OR source ILIKE ? ORDER BY date DESC LIMIT ?`,
        )
        .all(q, q, q, q, limit)
      return jsonResult({ query, tasks, events, reading, exercises, routines })
    },
  )

  // Full gym surface: exercises, routines, workouts, sets, notes, goals, schedule.
  registerGymTools(server)
  registerShoppingTools(server, { insertTaskRow, completeTask, jsonResult })
  registerReadingTools(server, { jsonResult })
  registerMealTools(server, { jsonResult })
  registerMealLibraryTools(server, { jsonResult })

  return server
}

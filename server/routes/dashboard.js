import { Router } from 'express'
import { db } from '../db/index.js'
import { localDateStr } from '../lib/helpers.js'
import { filterTasks } from '../lib/taskFilters.js'
import { nextReading } from '../lib/reading.js'
import { isDoneForPeriod } from '../lib/period.js'
import { DUE_SORT_KEY_T, isDueWithinNextHours } from '../lib/dueDate.js'

const router = Router()

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }
const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d }
const inDays = (n) => { const d = new Date(); d.setHours(23, 59, 59, 999); d.setDate(d.getDate() + n); return d }

// Daily lists have their own card, so the task lists below leave them out (is_daily = 0).
const TASK_SELECT = `SELECT t.*, p.short_code project_code, p.color project_color,
  (SELECT COUNT(*)::int FROM tasks c WHERE c.parent_id = t.id) AS subtask_total,
  (SELECT COUNT(*)::int FROM tasks c WHERE c.parent_id = t.id AND c.status = 'done') AS subtask_done
  FROM tasks t LEFT JOIN projects p ON p.id = t.project_id`

// GET /api/today — everything the user needs for "what do I do today?"
router.get('/today', async (req, res) => {
  const todayStart = startOfToday().toISOString()
  const todayEnd = endOfToday().toISOString()
  const todayDate = localDateStr() // local calendar day, not UTC
  const nowIso = new Date().toISOString()
  const weekEnd = inDays(7).toISOString()

  const events = await db.prepare(`SELECT e.*, p.short_code project_code FROM events e LEFT JOIN projects p ON p.id = e.project_id
    WHERE (e.all_day = 1 AND substr(e.start,1,10) = @date)
       OR (e.all_day = 0 AND e.start >= @start AND e.start <= @end)
    ORDER BY e.all_day DESC, e.start`).all({ date: todayDate, start: todayStart, end: todayEnd })

  // Tonight = rolling next 24 hours (not calendar day). Broad fetch, then filter in JS.
  const horizonDate = localDateStr(new Date(Date.now() + 24 * 60 * 60 * 1000))
  const dueTonightCandidates = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.is_daily = 0 AND t.status != 'done' AND t.due_date IS NOT NULL
      AND substr(t.due_date,1,10) >= @date AND substr(t.due_date,1,10) <= @horizon
    ORDER BY ${DUE_SORT_KEY_T}`).all({ date: todayDate, horizon: horizonDate })
  const dueToday = dueTonightCandidates.filter((t) => isDueWithinNextHours(t.due_date, 24))

  const overdue = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.is_daily = 0 AND t.status != 'done' AND t.due_date IS NOT NULL AND ${DUE_SORT_KEY_T} < @now AND substr(t.due_date,1,10) != @date ORDER BY ${DUE_SORT_KEY_T}`).all({ now: nowIso, date: todayDate })

  // Due in the next 7 days, excluding tonight's 24h window + overdue — so near deadlines are visible.
  const dueTonightIds = new Set(dueToday.map((t) => t.id))
  const dueThisWeekRaw = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.is_daily = 0 AND t.status != 'done' AND t.due_date IS NOT NULL AND ${DUE_SORT_KEY_T} > @end AND ${DUE_SORT_KEY_T} <= @weekEnd
    ORDER BY ${DUE_SORT_KEY_T}`).all({ end: todayEnd, weekEnd })
  const dueThisWeek = dueThisWeekRaw.filter((t) => !dueTonightIds.has(t.id))

  // Homework due in the next 24h, and homework due later this week.
  const homeworkTonight = dueToday.filter((t) => Number(t.is_homework) === 1)
  const homeworkThisWeek = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.status != 'done' AND t.is_homework = 1 AND t.due_date IS NOT NULL
      AND substr(t.due_date,1,10) >= @date AND ${DUE_SORT_KEY_T} <= @weekEnd
    ORDER BY ${DUE_SORT_KEY_T}`).all({ date: todayDate, weekEnd })

  const examsTonight = dueToday.filter((t) => Number(t.is_exam) === 1)
  const examsThisWeek = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.status != 'done' AND t.is_exam = 1 AND t.due_date IS NOT NULL
      AND substr(t.due_date,1,10) >= @date AND ${DUE_SORT_KEY_T} <= @weekEnd
    ORDER BY ${DUE_SORT_KEY_T}`).all({ date: todayDate, weekEnd })
  const examsUpcoming = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.status != 'done' AND t.is_exam = 1 AND t.due_date IS NOT NULL
      AND ${DUE_SORT_KEY_T} >= @now
    ORDER BY ${DUE_SORT_KEY_T}`).all({ now: nowIso })

  const priorities = await db.prepare('SELECT * FROM priorities WHERE active = 1 ORDER BY sort_order').all()
  const needsReply = (await db.prepare('SELECT COUNT(*) c FROM emails WHERE needs_reply = 1').get()).c
  const replyQueue = (await db.prepare('SELECT COUNT(*) c FROM reply_queue WHERE done = 0').get()).c

  // Pinned: open high/urgent tasks — surfaced in the header so they can't be missed.
  const pinned = await db.prepare(`${TASK_SELECT}
    WHERE t.parent_id IS NULL AND t.status != 'done' AND t.priority IN ('high','urgent')
    ORDER BY CASE t.priority WHEN 'urgent' THEN 0 ELSE 1 END, (t.due_date IS NULL), ${DUE_SORT_KEY_T}`).all()

  // Everything still to buy: dated first (sorted by due), then the wishlist.
  const shopping = filterTasks(
    await db.prepare(`${TASK_SELECT} WHERE t.parent_id IS NULL AND t.is_shopping = 1 AND t.status != 'done' ORDER BY t.created_at DESC`).all(),
    'shopping',
  )
  const shoppingDue = shopping.filter((t) => t.due_date && t.due_date <= localDateStr(inDays(8))).length
  const reading = await nextReading(3)

  res.json({
    date: todayDate,
    events,
    dueToday,
    overdue,
    dueThisWeek,
    homeworkTonight,
    homeworkThisWeek,
    examsTonight,
    examsThisWeek,
    examsUpcoming,
    pinned,
    shopping,
    reading,
    priorities: priorities.map((p) => ({ ...p, done_for_period: isDoneForPeriod(p) })),
    counts: {
      needsReply,
      replyQueue,
      overdue: overdue.length,
      dueToday: dueToday.length,
      dueThisWeek: dueThisWeek.length,
      homeworkTonight: homeworkTonight.length,
      homeworkThisWeek: homeworkThisWeek.length,
      examsTonight: examsTonight.length,
      examsThisWeek: examsThisWeek.length,
      examsUpcoming: examsUpcoming.length,
      pinned: pinned.length,
      shoppingDue,
    },
  })
})

// GET /api/bored — pages you flagged as "focus" to revisit. The curated list
// itself lives in /api/bored-items; this just surfaces flagged notes pages.
router.get('/bored', async (req, res) => {
  const focusPages = await db.prepare('SELECT id, title, icon FROM pages WHERE is_focus = 1 AND archived = 0 ORDER BY updated_at DESC').all()
  res.json({ focusPages })
})

export default router

import { db } from '../db/index.js'
import { cascadeDaily } from './daily.js'
import { END_OF_DAY_TIME } from './dueDate.js'
import { advanceDue, isRecurring, parseRecurrence } from './taskRecurrence.js'
import { localDateStr, now } from './helpers.js'

/** Shopping repeats from the day you actually order, not the day it was due. */
function nextShoppingDue({ due_date: due, recurrence }) {
  const today = `${localDateStr()}T${due?.slice(11) || END_OF_DAY_TIME}`
  const early = parseRecurrence(recurrence).weekdays && due > today
  return advanceDue(early ? due : today, recurrence, { skipRecess: false })
}

/**
 * Work out where a recurring task goes when it is completed, and untick its
 * checklist so the next occurrence starts fresh.
 * @returns {Promise<string|null>} next due date, or null if it should be marked
 *   done (not recurring, a daily list ticked for today, or the series has ended)
 */
export async function rollRecurringTask(task) {
  if (task.parent_id) return null // a daily item's rule only says which days it applies to
  if (Number(task.is_daily) === 1) {
    await cascadeDaily(task, 'done')
    return null
  }
  if (!isRecurring(task.recurrence)) return null
  const nextDue = Number(task.is_shopping) === 1
    ? nextShoppingDue(task)
    : advanceDue(task.due_date, task.recurrence)
  if (!nextDue) return null
  await db
    .prepare("UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = @ts WHERE parent_id = @id AND status = 'done'")
    .run({ id: task.id, ts: now() })
  return nextDue
}

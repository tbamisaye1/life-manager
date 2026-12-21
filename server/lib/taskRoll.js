import { db } from '../db/index.js'
import { advanceDue, isRecurring } from './taskRecurrence.js'
import { now } from './helpers.js'

/**
 * Work out where a recurring task goes when it is completed, and untick its
 * checklist so the next occurrence starts fresh.
 * @returns {Promise<string|null>} next due date, or null if it should be marked
 *   done for good (not recurring, or the series has reached its end date)
 */
export async function rollRecurringTask(task) {
  if (!isRecurring(task.recurrence)) return null
  const nextDue = advanceDue(task.due_date, task.recurrence)
  if (!nextDue) return null
  await db
    .prepare("UPDATE tasks SET status = 'todo', completed_at = NULL, updated_at = @ts WHERE parent_id = @id AND status = 'done'")
    .run({ id: task.id, ts: now() })
  return nextDue
}

/**
 * Server-side task bucketing. Mirrors src/lib/taskFilters.js for Tonight /
 * week / homework / exam views (Tonight = rolling next 24 hours).
 */
import { isDueWithinNextHours, dueSortKey } from './dueDate.js'

function daysUntil(due) {
  if (!due) return null
  const a = new Date(`${String(due).slice(0, 10)}T12:00:00`)
  const b = new Date()
  b.setHours(12, 0, 0, 0)
  return Math.round((a - b) / 86400000)
}

function isHomework(task) {
  return Number(task.is_homework) === 1 || task.is_homework === true
}

function isExam(task) {
  return Number(task.is_exam) === 1 || task.is_exam === true
}

export function isShopping(task) {
  return Number(task.is_shopping) === 1 || task.is_shopping === true
}

/** Match a task against the same filter keys the web UI uses. */
export function matchesFilter(task, filter) {
  if (filter === 'done') return task.status === 'done'
  if (task.status === 'done') return false
  if (filter === 'shopping') return isShopping(task)
  // Undated shopping is the wishlist: it lives on the Shopping page, not among to-dos.
  if (filter === 'all' || filter === 'open') return !isShopping(task) || !!task.due_date
  if (filter === 'homework') return isHomework(task)
  if (filter === 'exam' || filter === 'exams') return isExam(task)

  const hwOnly =
    filter === 'homework_tonight' ||
    filter === 'homework_week' ||
    filter === 'hw_tonight' ||
    filter === 'hw_week'
  if (hwOnly && !isHomework(task)) return false

  const examOnly =
    filter === 'exam_tonight' ||
    filter === 'exam_week' ||
    filter === 'exam_upcoming' ||
    filter === 'exam_overdue'
  if (examOnly && !isExam(task)) return false

  if (!task.due_date) {
    if (filter === 'upcoming' || filter === 'exam_upcoming') return false
    return filter === 'all' || filter === 'open'
  }

  const d = daysUntil(task.due_date)
  switch (filter) {
    case 'overdue':
    case 'exam_overdue':
      return d != null && d < 0
    case 'today':
    case 'tonight':
    case 'exam_tonight':
    case 'homework_tonight':
    case 'hw_tonight':
      return isDueWithinNextHours(task.due_date, 24)
    case 'week':
    case 'exam_week':
    case 'homework_week':
    case 'hw_week':
      return d != null && d >= 0 && d <= 7
    case 'upcoming':
    case 'exam_upcoming':
      return d != null && d >= 0
    default:
      return true
  }
}

export function filterTasks(tasks, filter) {
  return (tasks || [])
    .filter((t) => !t.parent_id)
    .filter((t) => matchesFilter(t, filter))
    .slice()
    .sort((a, b) => dueSortKey(a.due_date).localeCompare(dueSortKey(b.due_date)))
}

import { endOfWeek, addWeeks, format } from 'date-fns'
import { isShopping, isTopLevel } from './taskFilters'
import { parseRecurrence } from './taskRecurrence'
import { dueSortKey } from './format'

const dayKey = (d) => format(d, 'yyyy-MM-dd')
const sunday = (weeks = 0) => dayKey(endOfWeek(addWeeks(new Date(), weeks), { weekStartsOn: 1 }))

/** "When" choices for a purchase. Weeks end on Sunday. */
export const WHEN = [
  { key: 'someday', label: 'Someday', date: () => null },
  { key: 'week', label: 'This week', date: () => sunday() },
  { key: 'next', label: 'Next week', date: () => sunday(1) },
]

export const isSet = (task) => parseRecurrence(task.recurrence).frequency !== 'single'

/** Split tasks into the three kinds of shopping, plus what was bought lately. */
export function groupShopping(tasks) {
  const all = tasks.filter((t) => isTopLevel(t) && isShopping(t))
  const open = all.filter((t) => t.status !== 'done')
  const byDue = (a, b) => dueSortKey(a.due_date).localeCompare(dueSortKey(b.due_date))
  const once = open.filter((t) => !isSet(t))
  return {
    sets: open.filter(isSet).sort(byDue),
    dated: once.filter((t) => t.due_date).sort(byDue),
    wishlist: once.filter((t) => !t.due_date).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    bought: all.filter((t) => t.status === 'done').sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || '')).slice(0, 8),
  }
}

/** First link in the notes, so a wishlist item can open its product page. */
export function firstLink(notes) {
  const url = String(notes || '').match(/https?:\/\/[^\s)]+/)?.[0]
  if (!url) return null
  try { return { url, host: new URL(url).hostname.replace(/^www\./, '') } } catch { return null }
}

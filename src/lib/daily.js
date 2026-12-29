// Wording and small helpers for Daily. Mirrored in the mobile app (src/lib/daily.js).
export const WEEK = [1, 2, 3, 4, 5, 6, 0] // Monday first; 0 = Sunday
export const DAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
export const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const at = (date) => new Date(`${date}T12:00:00`)
export const dayText = (date) => at(date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
export const longDayText = (date) => at(date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

/** "Weekdays", "Mon, Wed" … or '' for every day. */
export function weekdaysText(weekdays) {
  if (!weekdays.length) return ''
  const key = [...weekdays].sort().join('')
  if (key === '12345') return 'Weekdays'
  if (key === '06') return 'Weekends'
  return WEEK.filter((d) => weekdays.includes(d)).map((d) => DAY_NAME[d].slice(0, 3)).join(', ')
}

/** Pick or drop a weekday. An empty choice means every day, so start from all seven. */
export function toggleWeekday(weekdays, d) {
  const now = weekdays.length ? weekdays : WEEK
  const next = now.includes(d) ? now.filter((x) => x !== d) : [...now, d]
  return next.length ? next : now
}

export const totals = (lists) => ({ done: lists.reduce((n, l) => n + l.done, 0), total: lists.reduce((n, l) => n + l.total, 0) })
export const percent = (x) => `${Math.round(x * 100)}%`
export const oneDecimal = (x) => String(Math.round(x * 10) / 10)

/** Why there is nothing to tick on this list today. */
export function restText(list) {
  if (!list.next_day) return `Ended on ${dayText(list.until)}`
  return `${list.off ? 'Day off' : 'Not today'}. Back on ${dayText(list.next_day)}`
}

export function tickItem(data, { id, done }) {
  return {
    ...data,
    lists: data.lists.map((l) => {
      const items = l.items.map((i) => (i.id === id ? { ...i, done } : i))
      return { ...l, items, done: items.filter((i) => i.today && i.done).length }
    }),
  }
}

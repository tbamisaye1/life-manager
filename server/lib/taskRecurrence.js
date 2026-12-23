/**
 * Task recurrence: legacy enum strings plus optional weekday sets.
 *
 * Stored in tasks.recurrence (TEXT):
 *   - "single" | "daily" | "weekly" | "monthly" | "yearly"  (legacy / simple)
 *   - JSON {"frequency":"weekly","weekdays":[1,5,6,0]}      (days matter)
 *     or {"frequency":"weekly","interval":4}               (every 4 weeks)
 *     plus optional "until":"YYYY-MM-DD" (last day it can fall on, inclusive)
 *     and "exclude":["YYYY-MM-DD", …] (dates to skip)
 *
 * Weekdays use the same 0=Sun..6=Sat convention as events / Google BYDAY.
 * Tasks are single-row: completing one rolls due_date to the next match.
 * Completing also skips Yale College recesses / no-class days (see yaleRecess.js).
 */

import { isYaleNoClassDay } from './yaleRecess.js'

const FREQUENCIES = new Set(['single', 'daily', 'weekly', 'monthly', 'yearly'])
const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const DOW_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const UNIT = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }
const SINGLE = { frequency: 'single', weekdays: null, interval: null, until: null, exclude: null }

function normalizeWeekdays(raw) {
  if (!Array.isArray(raw) || !raw.length) return null
  const out = []
  for (const v of raw) {
    let n = v
    if (typeof v === 'string') {
      const key = v.trim().toLowerCase().slice(0, 3)
      const idx = DOW_NAMES.indexOf(key)
      if (idx < 0) continue
      n = idx
    }
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 6) continue
    if (!out.includes(n)) out.push(n)
  }
  return out.length ? out.sort((a, b) => a - b) : null
}

/** Keep a valid YYYY-MM-DD (datetimes are trimmed to their day); anything else is null. */
function normalizeDay(raw) {
  if (typeof raw !== 'string') return null
  const day = raw.trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const d = new Date(`${day}T12:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : null
}

/** "Every N …" as a whole number from 2 to 52; 1 or anything else means every time. */
function normalizeInterval(raw) {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 2 && n <= 52 ? n : null
}

function normalizeExclude(raw) {
  if (!Array.isArray(raw)) return null
  const days = [...new Set(raw.map(normalizeDay).filter(Boolean))].sort()
  return days.length ? days : null
}

/**
 * @returns {{ frequency: string, weekdays: number[]|null, until: string|null, exclude: string[]|null }}
 */
export function parseRecurrence(value) {
  if (value == null || value === '') return { ...SINGLE }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const frequency = FREQUENCIES.has(value.frequency) ? value.frequency : 'weekly'
    return {
      frequency,
      weekdays: normalizeWeekdays(value.weekdays ?? value.days_of_week),
      interval: normalizeInterval(value.interval),
      until: normalizeDay(value.until),
      exclude: normalizeExclude(value.exclude),
    }
  }
  if (typeof value !== 'string') return { ...SINGLE }
  const trimmed = value.trim()
  if (FREQUENCIES.has(trimmed)) return { ...SINGLE, frequency: trimmed }
  if (trimmed.startsWith('{')) {
    try {
      return parseRecurrence(JSON.parse(trimmed))
    } catch {
      return { ...SINGLE }
    }
  }
  // Compact form: weekly:1,5,6,0 or weekly:mon,fri,sat,sun
  const m = trimmed.match(/^(daily|weekly|monthly|yearly):(.+)$/i)
  if (m) {
    const parts = m[2].split(/[,\s]+/).filter(Boolean)
    return { ...SINGLE, frequency: m[1].toLowerCase(), weekdays: normalizeWeekdays(parts) }
  }
  return { ...SINGLE }
}

/**
 * Persist form for the TEXT column. Plain enum when there are no extra rules; JSON otherwise.
 */
export function serializeRecurrence(input) {
  const { frequency, weekdays, interval, until, exclude } = parseRecurrence(input)
  if (frequency === 'single' || !frequency) return 'single'
  // "Every N weeks" and "on these days" don't combine: picked days win.
  const every = weekdays ? null : interval
  if (!weekdays && !every && !until && !exclude) return frequency
  return JSON.stringify({
    frequency,
    ...(weekdays && { weekdays }),
    ...(every && { interval: every }),
    ...(until && { until }),
    ...(exclude && { exclude }),
  })
}

/** Build storage value from MCP/HTTP fields. `daysOfWeek: undefined` keeps existing weekdays from recurrence; `[]` clears them.
 * `until` / `exclude` work the same way: undefined keeps, null / '' / [] clears. */
export function encodeRecurrenceFields(recurrence, daysOfWeek, { until, exclude, interval } = {}) {
  const base = parseRecurrence(recurrence ?? 'single')
  const weekdays = daysOfWeek === undefined ? base.weekdays : normalizeWeekdays(daysOfWeek)
  let frequency = base.frequency
  // days without an explicit frequency → weekly (matches calendar event behavior)
  if (weekdays?.length && frequency === 'single') frequency = 'weekly'
  return serializeRecurrence({
    frequency,
    weekdays,
    interval: interval === undefined ? base.interval : interval,
    until: until === undefined ? base.until : until,
    exclude: exclude === undefined ? base.exclude : exclude,
  })
}

export function isRecurring(value) {
  const { frequency } = parseRecurrence(value)
  return frequency !== 'single'
}

/**
 * One raw step forward (no recess skip). Used internally by advanceDue.
 */
function advanceDueOnce(due, recurrence) {
  const { frequency, weekdays, interval } = parseRecurrence(recurrence)
  const n = interval || 1
  const dateOnly = !due || due.length <= 10
  const base = due ? new Date(dateOnly ? `${due.slice(0, 10)}T12:00:00` : due) : new Date()

  if (weekdays?.length) {
    const cur = new Date(base)
    cur.setDate(cur.getDate() + 1)
    for (let i = 0; i < 8; i++) {
      if (weekdays.includes(cur.getDay())) {
        return formatDue(cur, due, dateOnly)
      }
      cur.setDate(cur.getDate() + 1)
    }
    return formatDue(cur, due, dateOnly)
  }

  if (frequency === 'monthly') base.setMonth(base.getMonth() + n)
  else if (frequency === 'yearly') base.setFullYear(base.getFullYear() + n)
  else if (frequency === 'weekly') base.setDate(base.getDate() + 7 * n)
  else base.setDate(base.getDate() + n) // daily
  return formatDue(base, due, dateOnly)
}

/**
 * Advance a due date by one occurrence, preserving date-only vs timed ISO.
 * With weekdays, walks forward day-by-day to the next matching weekday.
 * Skips Yale recesses / no-class days so weekly homework does not land on break,
 * plus any dates in the rule's own exclude list. Pass skipRecess: false for
 * things that carry on over breaks (shopping).
 * @returns {string|null} null when the series has ended (next date is past `until`)
 */
export function advanceDue(due, recurrence, { skipRecess = true } = {}) {
  const { until, exclude } = parseRecurrence(recurrence)
  let next = advanceDueOnce(due, recurrence)
  let recessSkips = 0
  for (;;) {
    const day = next.slice(0, 10)
    if (until && day > until) return null
    if (!exclude?.includes(day)) {
      if (!skipRecess || !isYaleNoClassDay(next) || recessSkips >= 14) return next
      recessSkips++
    }
    next = advanceDueOnce(next, recurrence)
  }
}

/** Move a due date that sits on a skipped date to the next allowed one. */
export function alignDue(due, recurrence) {
  const { exclude } = parseRecurrence(recurrence)
  if (!due || !exclude?.includes(due.slice(0, 10))) return due
  return advanceDue(due, recurrence) ?? due
}

function formatDue(d, originalDue, dateOnly) {
  if (dateOnly) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  // Preserve clock time from the original timed due when possible.
  if (originalDue && originalDue.includes('T')) {
    const time = originalDue.slice(11)
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}T${time}`
  }
  return d.toISOString()
}

function shortDay(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function formatRecurrenceLabel(value) {
  const { frequency, weekdays, interval, until, exclude } = parseRecurrence(value)
  if (frequency === 'single') return null
  const parts = [interval ? `Every ${interval} ${UNIT[frequency]}` : frequency[0].toUpperCase() + frequency.slice(1)]
  if (weekdays) parts.push(weekdays.map((d) => DOW_LABEL[d]).join(', '))
  if (until) parts.push(`until ${shortDay(until)}`)
  if (exclude) parts.push(`${exclude.length} skipped`)
  return parts.join(' · ')
}

export const RECURRENCE_FREQUENCIES = ['single', 'daily', 'weekly', 'monthly', 'yearly']
export { DOW_NAMES, DOW_LABEL }

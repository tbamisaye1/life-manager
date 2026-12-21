/**
 * Client-side mirror of server/lib/taskRecurrence.js (parse / serialize / label).
 * Keep in sync when changing the storage format.
 */

const FREQUENCIES = new Set(['single', 'daily', 'weekly', 'monthly', 'yearly'])
export const DOW_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
export const DOW_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const RECURRENCE_FREQUENCIES = ['single', 'daily', 'weekly', 'monthly', 'yearly']
const SINGLE = { frequency: 'single', weekdays: null, until: null, exclude: null }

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

function normalizeExclude(raw) {
  if (!Array.isArray(raw)) return null
  const days = [...new Set(raw.map(normalizeDay).filter(Boolean))].sort()
  return days.length ? days : null
}

export function parseRecurrence(value) {
  if (value == null || value === '') return { ...SINGLE }
  if (typeof value === 'object' && !Array.isArray(value)) {
    const frequency = FREQUENCIES.has(value.frequency) ? value.frequency : 'weekly'
    return {
      frequency,
      weekdays: normalizeWeekdays(value.weekdays ?? value.days_of_week),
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
  const m = trimmed.match(/^(daily|weekly|monthly|yearly):(.+)$/i)
  if (m) {
    return { ...SINGLE, frequency: m[1].toLowerCase(), weekdays: normalizeWeekdays(m[2].split(/[,\s]+/).filter(Boolean)) }
  }
  return { ...SINGLE }
}

export function serializeRecurrence(input) {
  const { frequency, weekdays, until, exclude } = parseRecurrence(input)
  if (frequency === 'single' || !frequency) return 'single'
  if (!weekdays && !until && !exclude) return frequency
  return JSON.stringify({
    frequency,
    ...(weekdays && { weekdays }),
    ...(until && { until }),
    ...(exclude && { exclude }),
  })
}

function shortDay(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function formatRecurrenceLabel(value) {
  const { frequency, weekdays, until, exclude } = parseRecurrence(value)
  if (frequency === 'single') return null
  const parts = [frequency[0].toUpperCase() + frequency.slice(1)]
  if (weekdays) parts.push(weekdays.map((d) => DOW_LABEL[d]).join(', '))
  if (until) parts.push(`until ${shortDay(until)}`)
  if (exclude) parts.push(`${exclude.length} skipped`)
  return parts.join(' · ')
}

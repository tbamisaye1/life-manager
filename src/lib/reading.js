import { differenceInCalendarDays, format, parseISO } from 'date-fns'

// Same colours as the reading section of the daily brief email.
const SECTION_COLORS = {
  'Justice & law': '#8c3b3b',
  'AI, evidence & security': '#3d5a80',
  'Building & tech': '#2f6f5e',
  'Ideas & people': '#6a4c93',
  Writing: '#b5651d',
  'Classics & culture': '#8a6d1d',
  'The wider world': '#4a5868',
}
export const sectionColor = (section) => SECTION_COLORS[section] || '#71717a'
export const SECTION_ORDER = Object.keys(SECTION_COLORS)

export function dayLabel(date) {
  const d = parseISO(date)
  const ago = differenceInCalendarDays(new Date(), d)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return format(d, 'EEEE, MMM d')
}

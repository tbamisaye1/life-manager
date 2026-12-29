import { cn } from '../../lib/cn'
import { DAY_LETTER, DAY_NAME, WEEK, toggleWeekday } from '../../lib/daily'

/** Which weekdays something applies to. Nothing picked out means every day. */
export function WeekdayPicker({ value, onChange }) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="Days of the week">
      {WEEK.map((d) => {
        const on = !value.length || value.includes(d)
        return (
          <button
            key={d} type="button" aria-pressed={on} aria-label={DAY_NAME[d]} onClick={() => onChange(toggleWeekday(value, d))}
            className={cn('h-10 w-10 rounded-full text-sm font-semibold transition-colors focus-ring', on ? 'bg-accent-600 text-white' : 'bg-zinc-100 text-zinc-500 hover:bg-zinc-200')}
          >
            {DAY_LETTER[d]}
          </button>
        )
      })}
    </div>
  )
}

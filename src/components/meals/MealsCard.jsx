import { Link } from 'react-router-dom'
import { ChevronRight, Utensils } from 'lucide-react'
import { dayKey, gramText, kcalText, nextSlot } from '../../lib/meals'
import { useMealDay } from '../../hooks/useMeals'
import { TargetBars } from './TargetBars'

/** Today's food at a glance. The whole card opens Meals. */
export function MealsCard() {
  const { data: day, isError } = useMealDay(dayKey())
  if (!day && !isError) return <div className="mb-6 h-[9.5rem] animate-pulse rounded-xl border border-zinc-200 bg-white lg:h-24" />
  const next = day && nextSlot(day, true)
  return (
    <Link to="/meals" className="mb-6 block rounded-xl border border-zinc-200 bg-white p-4 transition-shadow hover:shadow-sm focus-ring">
      {isError ? <p className="text-sm text-zinc-500">Meals couldn't load. Tap to open and try again.</p> : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600"><Utensils className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] text-zinc-500">{next ? `Next: ${next.label.toLowerCase()}` : 'Meals'}</span>
              <span className="block truncate text-[15px] font-semibold text-zinc-900">{next ? next.name : day.slots.every((s) => s.status === 'empty') ? 'Nothing planned today' : 'Everything is logged for today'}</span>
              {next && <span className="block text-[13px] tabular-nums text-zinc-500">{kcalText(next.left.kcal)} · {next.left.protein == null ? 'protein unknown' : `${gramText(next.left.protein)} protein`}</span>}
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400" />
          </div>
          <TargetBars day={day} compact />
        </div>
      )}
    </Link>
  )
}

import { Link } from 'react-router-dom'
import { ChevronRight, Repeat } from 'lucide-react'
import { ProgressBar } from '../ui'
import { restText, totals } from '../../lib/daily'
import { useDaily, useTickDaily } from '../../hooks/useDaily'
import { DailyItemRow } from './DailyItemRow'

/** Today's daily list on the home page. Tick things off here; open it to change them. */
export function DailyCard() {
  const { data, isError } = useDaily()
  const tick = useTickDaily()
  if (!data && !isError) return <div className="mb-4 h-40 animate-pulse rounded-xl border border-zinc-200 bg-white" />
  const { done, total } = totals(data?.lists || [])
  const items = (data?.lists || []).flatMap((l) => l.items.filter((i) => i.today))
  const line = isError && !data ? "Couldn't load. Open to try again"
    : !data.lists.length ? 'Set up the things you want to do every day'
      : !total ? (data.lists.length === 1 && data.lists[0].items.length && !data.lists[0].on ? restText(data.lists[0]) : 'Nothing on today')
        : done === total ? 'All done for today' : `${done} of ${total} done`
  return (
    <section className="mb-4 rounded-xl border border-zinc-200 bg-white" aria-label="Daily">
      <Link to="/daily" className="flex items-center gap-3 rounded-xl p-4 focus-ring">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-50 text-accent-600"><Repeat className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-zinc-900">Daily</span>
          <span className="block text-[13px] tabular-nums text-zinc-500">{line}</span>
        </span>
        {total > 0 && <ProgressBar value={(done / total) * 100} className="hidden w-32 sm:block" />}
        <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400" />
      </Link>
      {items.length > 0 && (
        <div className="grid gap-x-8 border-t border-zinc-100 px-4 py-1.5 lg:grid-cols-2">
          {items.map((i) => <DailyItemRow key={i.id} item={i} onTick={tick.mutate} />)}
        </div>
      )}
    </section>
  )
}

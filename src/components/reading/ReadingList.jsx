import { useEffect, useRef } from 'react'
import { Star } from 'lucide-react'
import { dayLabel, sectionColor } from '../../lib/reading'
import { cn } from '../../lib/cn'

/** Compact list that scrolls inside itself, grouped by day with sticky headings. */
export function ReadingList({ days, selectedId, onSelect }) {
  const selectedRef = useRef(null)
  useEffect(() => { selectedRef.current?.scrollIntoView({ block: 'nearest' }) }, [selectedId])

  return (
    <div className="min-h-72 flex-1 scroll-pt-9 overflow-y-auto rounded-2xl border border-zinc-200 bg-white lg:min-h-0">
      {days.map(([date, list]) => (
        <section key={date}>
          <h3 className="sticky top-0 z-[1] flex justify-between border-b border-zinc-100 bg-white px-4 py-2 text-xs font-semibold text-zinc-600">
            {dayLabel(date)} <span className="font-normal tabular-nums text-zinc-500">{list.length}</span>
          </h3>
          {list.map((i) => {
            const selected = i.id === selectedId
            return (
              <button
                key={i.id}
                ref={selected ? selectedRef : null}
                type="button"
                aria-current={selected}
                onClick={() => onSelect(i.id)}
                className={cn(
                  'flex w-full scroll-mt-9 items-start gap-3 px-4 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500',
                  selected ? 'bg-zinc-100' : 'hover:bg-zinc-50',
                )}
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sectionColor(i.section) }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={cn('line-clamp-2 text-sm leading-snug', selected ? 'font-semibold text-zinc-900' : 'text-zinc-800')}>{i.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-zinc-500">{i.source || i.kind}</span>
                </span>
                {!!i.saved && <Star className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" aria-label="Starred" />}
                {i.minutes && <span className="mt-0.5 shrink-0 text-xs tabular-nums text-zinc-500">{i.minutes} min</span>}
              </button>
            )
          })}
        </section>
      ))}
    </div>
  )
}

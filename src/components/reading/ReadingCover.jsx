import { ArrowUpRight, Check, RotateCcw, Star } from 'lucide-react'
import { dayLabel, sectionColor } from '../../lib/reading'
import { cn } from '../../lib/cn'

const ghost = 'inline-flex h-10 items-center gap-2 rounded-lg bg-white/15 px-3.5 text-sm font-medium text-white transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

/** The selected piece, on a cover in its topic's colour. */
export function ReadingCover({ item, onRead, onStar }) {
  const read = !!item.read_at
  const saved = !!item.saved
  return (
    <article
      aria-live="polite"
      className="flex flex-col rounded-2xl p-6 text-white transition-colors duration-300 motion-reduce:transition-none lg:min-h-0 lg:flex-1 lg:p-8 lg:[@media(max-height:760px)]:p-5"
      style={{ backgroundColor: `color-mix(in srgb, ${sectionColor(item.section)} 78%, black)` }}
    >
      <div className="flex items-start justify-between gap-6">
        <div className="text-sm text-white/85">
          <p className="font-semibold text-white">{item.topic || item.section || 'Reading'}</p>
          <p className="mt-0.5"><span className="capitalize">{item.kind}</span> · {dayLabel(item.date)}</p>
        </div>
        {item.minutes && (
          <p className="shrink-0 text-right leading-none">
            <span className="text-5xl font-bold tabular-nums tracking-tight">{item.minutes}</span>
            <span className="ml-1 text-sm text-white/85">min</span>
          </p>
        )}
      </div>

      <div className="my-5 lg:[@media(max-height:760px)]:my-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        <h2 className="max-w-[24ch] text-balance text-2xl font-bold leading-tight tracking-tight lg:text-[2rem] lg:[@media(max-height:760px)]:text-xl">{item.title}</h2>
        <p className="mt-3 text-sm text-white/85">{[item.source, item.author].filter(Boolean).join(' · ')}</p>
        {item.why && <p className="mt-4 max-w-[58ch] text-[15px] leading-relaxed text-white/95">{item.why}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Read it <ArrowUpRight className="h-4 w-4" />
        </a>
        <button type="button" onClick={onRead} className={ghost}>
          {read ? <><RotateCcw className="h-4 w-4" /> Mark unread</> : <><Check className="h-4 w-4" /> Done</>}
        </button>
        <button type="button" onClick={onStar} aria-pressed={saved} className={ghost}>
          <Star className={cn('h-4 w-4', saved && 'fill-amber-300 text-amber-300')} /> {saved ? 'Starred' : 'Star'}
        </button>
      </div>
    </article>
  )
}

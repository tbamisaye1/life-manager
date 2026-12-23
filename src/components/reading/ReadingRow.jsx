import { Star } from 'lucide-react'
import { Checkbox, IconButton } from '../ui'
import { sectionColor } from '../../lib/reading'
import { cn } from '../../lib/cn'

/** One thing to read. `compact` drops the summary for the dashboard. */
export function ReadingRow({ item, onUpdate, compact = false }) {
  const read = !!item.read_at
  const saved = !!item.saved
  const meta = [!compact && (item.topic || item.section), item.kind, item.minutes && `${item.minutes} min`, item.source].filter(Boolean)

  return (
    <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-zinc-50">
      <Checkbox round checked={read} onChange={() => onUpdate({ id: item.id, read: !read })} label={`Mark ${item.title} read`} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className={cn('rounded text-[15px] font-medium leading-snug hover:underline focus-ring', read ? 'text-zinc-400' : 'text-zinc-900')}
        >
          {item.title}
        </a>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sectionColor(item.section) }} aria-hidden />
          <span>{meta.join(' · ')}</span>
        </p>
        {!compact && item.why && !read && <p className="mt-1.5 max-w-[70ch] text-sm leading-relaxed text-zinc-600">{item.why}</p>}
      </div>
      <IconButton label={saved ? 'Remove star' : 'Star'} aria-pressed={saved} onClick={() => onUpdate({ id: item.id, saved: !saved })} className="-mt-1">
        <Star className={cn('h-4 w-4', saved && 'fill-amber-400 text-amber-500')} />
      </IconButton>
    </div>
  )
}

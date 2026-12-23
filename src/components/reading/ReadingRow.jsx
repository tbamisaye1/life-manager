import { Star } from 'lucide-react'
import { Checkbox, IconButton } from '../ui'
import { sectionColor } from '../../lib/reading'
import { cn } from '../../lib/cn'

/** One thing to read, as shown on the dashboard. */
export function ReadingRow({ item, onUpdate }) {
  const saved = !!item.saved
  return (
    <div className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-zinc-50">
      <Checkbox round checked={!!item.read_at} onChange={() => onUpdate({ id: item.id, read: !item.read_at })} label={`Mark ${item.title} read`} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <a href={item.url} target="_blank" rel="noreferrer" className="rounded text-[15px] font-medium leading-snug text-zinc-900 hover:underline focus-ring">
          {item.title}
        </a>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: sectionColor(item.section) }} aria-hidden />
          {[item.kind, item.minutes && `${item.minutes} min`, item.source].filter(Boolean).join(' · ')}
        </p>
      </div>
      <IconButton label={saved ? 'Remove star' : 'Star'} aria-pressed={saved} onClick={() => onUpdate({ id: item.id, saved: !saved })} className="-mt-1">
        <Star className={cn('h-4 w-4', saved && 'fill-amber-400 text-amber-500')} />
      </IconButton>
    </div>
  )
}

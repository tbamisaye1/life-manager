import { ExternalLink, Repeat } from 'lucide-react'
import { Checkbox, DeadlineBadge } from '../ui'
import { firstLink, isSet } from '../../lib/shopping'
import { formatRecurrenceLabel } from '../../lib/taskRecurrence'
import { cn } from '../../lib/cn'

/** One thing to buy. `action` replaces the date badge for undated items. */
export function ShoppingRow({ task, onToggle, onOpen, action }) {
  const done = task.status === 'done'
  const link = firstLink(task.notes)
  const note = link ? task.notes.replace(link.url, '').trim() : task.notes
  const total = Number(task.subtask_total) || 0

  return (
    <div className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-zinc-50">
      <Checkbox round checked={done} onChange={() => onToggle(task)} label={isSet(task) ? `Mark ${task.title} ordered` : `Bought ${task.title}`} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => onOpen(task)} className="block max-w-full truncate rounded text-left text-sm text-zinc-800 focus-ring">
          <span className={cn(done && 'text-zinc-400 line-through')}>{task.title}</span>
        </button>
        {(isSet(task) || total > 0 || note || link) && (
          <div className="mt-0.5 flex min-w-0 items-center gap-2 text-xs text-zinc-500">
            {isSet(task) && <span className="inline-flex shrink-0 items-center gap-1"><Repeat className="h-3 w-3" /> {formatRecurrenceLabel(task.recurrence)}</span>}
            {total > 0 && <span className="shrink-0">{total} {total === 1 ? 'item' : 'items'}</span>}
            {note && <span className="truncate">{note}</span>}
            {link && (
              <a href={link.url} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 rounded text-accent-600 hover:underline focus-ring">
                {link.host} <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>
      {task.due_date && !done ? <DeadlineBadge date={task.due_date.slice(0, 10)} /> : action}
    </div>
  )
}

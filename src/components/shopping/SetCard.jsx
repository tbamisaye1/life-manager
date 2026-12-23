import { useState } from 'react'
import { PackageCheck, Pencil, Plus, Repeat, Undo2 } from 'lucide-react'
import { Button, Card, Checkbox, DeadlineBadge, IconButton } from '../ui'
import { tasks as tasksResource } from '../../hooks/resources'
import { subtasksOf } from '../../lib/taskFilters'
import { formatRecurrenceLabel } from '../../lib/taskRecurrence'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'

/** A saved order that repeats: tick items into the basket, then mark it ordered. */
export function SetCard({ set, allTasks, onOpen }) {
  const [draft, setDraft] = useState('')
  const [before, setBefore] = useState(null) // what to restore if "Ordered" was a mis-tap
  const create = tasksResource.useCreate()
  const update = tasksResource.useUpdate()
  const items = subtasksOf(allTasks, set.id)
  const ticked = items.filter((i) => i.status === 'done')

  const addItem = (e) => {
    e.preventDefault()
    if (!draft.trim()) return
    create.mutate({ title: draft.trim(), parent_id: set.id })
    setDraft('')
  }
  const order = () => {
    const previous = { due_date: set.due_date, ticked: ticked.map((i) => i.id) }
    update.mutate({ id: set.id, status: 'done' }, { onSuccess: () => setBefore(previous) })
  }
  const undo = () => {
    update.mutate({ id: set.id, due_date: before.due_date })
    before.ticked.forEach((id) => update.mutate({ id, status: 'done' }))
    setBefore(null)
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-zinc-900">{set.title}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><Repeat className="h-3 w-3" /> {formatRecurrenceLabel(set.recurrence)}</span>
            {set.due_date ? <DeadlineBadge date={set.due_date.slice(0, 10)} /> : <span>No order date yet</span>}
          </div>
        </div>
        <IconButton label={`Edit ${set.title}`} onClick={() => onOpen(set)}><Pencil className="h-4 w-4" /></IconButton>
      </div>

      <ul>
        {items.map((i) => {
          const done = i.status === 'done'
          return (
            <li key={i.id} className="flex items-center gap-3 px-4 py-1.5">
              <Checkbox checked={done} onChange={() => update.mutate({ id: i.id, status: done ? 'todo' : 'done' })} label={`${i.title} in basket`} />
              <span className={cn('min-w-0 flex-1 truncate text-sm', done ? 'text-zinc-400 line-through' : 'text-zinc-700')}>{i.title}</span>
            </li>
          )
        })}
      </ul>

      <form onSubmit={addItem} className="flex items-center gap-3 px-4 pb-3 pt-1.5">
        <Plus className="h-[18px] w-[18px] shrink-0 text-zinc-300" aria-hidden />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add an item"
          aria-label={`Add an item to ${set.title}`}
          className="h-8 min-w-0 flex-1 rounded bg-transparent text-sm text-zinc-800 placeholder:text-zinc-400 focus-ring"
        />
      </form>

      <div className="flex min-h-12 items-center justify-between gap-3 border-t border-zinc-100 bg-zinc-50/60 px-4 py-2">
        {before ? (
          <>
            <span className="text-xs text-zinc-600">Ordered. Next one {formatDate(set.due_date, 'EEE, MMM d')}</span>
            <Button size="sm" variant="ghost" onClick={undo}><Undo2 className="h-3.5 w-3.5" /> Undo</Button>
          </>
        ) : (
          <>
            <span className="text-xs tabular-nums text-zinc-500">{items.length ? `${ticked.length} of ${items.length} in basket` : 'No items yet'}</span>
            <Button size="sm" onClick={order} disabled={!items.length || update.isPending}><PackageCheck className="h-3.5 w-3.5" /> Ordered</Button>
          </>
        )}
      </div>
    </Card>
  )
}

import { useState } from 'react'
import { ChevronDown, PackageCheck, Pencil, Plus, Repeat, Trash2, Undo2 } from 'lucide-react'
import { Button, Checkbox, DeadlineBadge, IconButton } from '../ui'
import { tasks as tasksResource } from '../../hooks/resources'
import { subtasksOf } from '../../lib/taskFilters'
import { formatRecurrenceLabel } from '../../lib/taskRecurrence'
import { formatDate } from '../../lib/format'
import { cn } from '../../lib/cn'

/** A repeat order or a one-off list, like the week's groceries. Folds to one line; open it to tick items off and mark it ordered. */
export function SetCard({ set, allTasks, open, onToggle, onEdit }) {
  const [draft, setDraft] = useState('')
  const [before, setBefore] = useState(null) // what to restore if "Ordered" was a mis-tap
  const create = tasksResource.useCreate()
  const update = tasksResource.useUpdate()
  const remove = tasksResource.useRemove()
  const repeats = Boolean(set.recurrence) && set.recurrence !== 'single'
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

  const onDelete = () => {
    if (window.confirm(`Delete “${set.title}” and everything in it?`)) remove.mutate(set.id)
  }

  return (
    <div>
      <div className="flex items-center pr-2 transition-colors hover:bg-zinc-50">
      <h3 className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex w-full items-center gap-3 py-3 pl-4 pr-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-500"
        >
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-zinc-400 transition-transform motion-reduce:transition-none', !open && '-rotate-90')} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-zinc-900">{set.title}</span>
            <span className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500">
              {repeats && <><Repeat className="h-3 w-3" /> {formatRecurrenceLabel(set.recurrence)} · </>}{ticked.length ? `${ticked.length} of ${items.length} in basket` : `${items.length} ${items.length === 1 ? 'item' : 'items'}`}
            </span>
          </span>
          {set.due_date ? <DeadlineBadge date={set.due_date.slice(0, 10)} /> : <span className="shrink-0 text-xs text-zinc-500">No date yet</span>}
        </button>
      </h3>
      <IconButton label={`Delete ${set.title}`} onClick={onDelete} disabled={remove.isPending}><Trash2 className="h-4 w-4" /></IconButton>
      </div>

      {open && <>
      <ul className="max-h-72 overflow-y-auto">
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
            <Button size="sm" variant="ghost" onClick={() => onEdit(set)} aria-label={`Edit ${set.title}`}><Pencil className="h-3.5 w-3.5" /> Edit</Button>
            <Button size="sm" onClick={order} disabled={!items.length || update.isPending}><PackageCheck className="h-3.5 w-3.5" /> {repeats ? 'Ordered' : 'All bought'}</Button>
          </>
        )}
      </div>
      </>}
    </div>
  )
}

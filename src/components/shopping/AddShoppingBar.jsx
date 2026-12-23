import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button, Input } from '../ui'
import { tasks } from '../../hooks/resources'
import { WHEN } from '../../lib/shopping'
import { cn } from '../../lib/cn'

/** One line to add something to buy: what, and roughly when. */
export function AddShoppingBar({ defaultWhen = 'someday' }) {
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState(defaultWhen)
  const [day, setDay] = useState('')
  const create = tasks.useCreate()

  const submit = (e) => {
    e.preventDefault()
    const name = title.trim()
    if (!name) return
    const due_date = when === 'day' ? day || null : WHEN.find((w) => w.key === when).date()
    create.mutate({ title: name, due_date, is_shopping: 1 }, { onError: () => setTitle(name) })
    setTitle('')
  }

  const chip = (active) => cn(
    'h-8 rounded-full px-3 text-xs font-medium transition-colors focus-ring',
    active ? 'bg-accent-600 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
  )

  return (
    <form onSubmit={submit} className="space-y-2.5">
      <div className="flex gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What do you need to buy?" aria-label="What do you need to buy?" />
        <Button variant="primary" type="submit" disabled={!title.trim() || (when === 'day' && !day)}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="When">
        {WHEN.map((w) => (
          <button key={w.key} type="button" aria-pressed={when === w.key} onClick={() => setWhen(w.key)} className={chip(when === w.key)}>
            {w.label}
          </button>
        ))}
        <button type="button" aria-pressed={when === 'day'} onClick={() => setWhen('day')} className={chip(when === 'day')}>
          By a date
        </button>
        {when === 'day' && (
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Buy by" className="h-8 w-auto text-xs" />
        )}
      </div>
      {create.isError && <p className="text-xs text-red-600">That didn't save. Try again.</p>}
    </form>
  )
}

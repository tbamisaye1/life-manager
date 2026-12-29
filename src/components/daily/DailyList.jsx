import { useState } from 'react'
import { Moon, MoreHorizontal, Pencil, Plus, Settings2, Sun, Undo2 } from 'lucide-react'
import { Button, Card, DropdownMenu, IconButton } from '../ui'
import { restText, weekdaysText } from '../../lib/daily'
import { useAddDailyItem, useDailyRule, useTickDaily } from '../../hooks/useDaily'
import { DailyItemRow } from './DailyItemRow'
import { DailyItemSheet } from './DailyItemSheet'
import { DailyListSheet } from './DailyListSheet'

const resting = (list, item) => (item.off ? 'Skipped today' : list.on ? weekdaysText(item.weekdays) : '')

/** One list: tick things off, add more, and take the day (or one item) off. */
export function DailyList({ list, today }) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(null)
  const [settings, setSettings] = useState(false)
  const tick = useTickDaily()
  const add = useAddDailyItem()
  const rule = useDailyRule()
  const error = tick.error || add.error || rule.error
  const items = [...list.items.filter((i) => i.today), ...list.items.filter((i) => !i.today)]
  const open = list.items.find((i) => i.id === editing)

  const submit = (e) => {
    e.preventDefault()
    if (draft.trim()) add.mutate({ title: draft.trim(), parent_id: list.id }, { onSuccess: () => setDraft('') })
  }
  const menu = (i) => [
    { key: 'edit', label: 'Edit', icon: Pencil, onSelect: () => setEditing(i.id) },
    !list.single && list.on && (i.today || i.off) && (i.off
      ? { key: 'on', label: 'Bring back today', icon: Undo2, onSelect: () => rule.mutate({ id: i.id, on: today }) }
      : { key: 'off', label: 'Skip today', icon: Moon, onSelect: () => rule.mutate({ id: i.id, off: today }) }),
  ].filter(Boolean)

  return (
    <Card>
      <div className="flex items-center gap-1 py-3 pl-4 pr-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold text-zinc-900">{list.title}</h2>
          <p className="text-[13px] tabular-nums text-zinc-500">
            {!list.on ? restText(list) : !list.total ? 'Nothing on today' : list.done === list.total ? 'All done for today' : `${list.done} of ${list.total} done`}
          </p>
        </div>
        {list.off
          ? <Button size="sm" onClick={() => rule.mutate({ id: list.id, on: today })}><Sun className="h-4 w-4" /> Do it today</Button>
          : list.on && <Button size="sm" variant="ghost" onClick={() => rule.mutate({ id: list.id, off: today })}><Moon className="h-4 w-4" /> Day off</Button>}
        <IconButton label={`Settings for ${list.title}`} onClick={() => setSettings(true)} className="h-9 w-9"><Settings2 className="h-4 w-4" /></IconButton>
      </div>

      {error && <p role="alert" className="mx-4 mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</p>}

      <div className="border-t border-zinc-100 py-1">
        {items.map((i) => (
          <DailyItemRow key={i.id} item={i} onTick={tick.mutate} disabled={!i.today} className="pl-4 pr-2">
            {resting(list, i) && <span className="shrink-0 text-[13px] text-zinc-500">{resting(list, i)}</span>}
            <DropdownMenu items={menu(i)} trigger={<IconButton label={`Options for ${i.title}`} className="h-9 w-9 text-zinc-400"><MoreHorizontal className="h-4 w-4" /></IconButton>} />
          </DailyItemRow>
        ))}
      </div>

      <form onSubmit={submit} className="flex items-center gap-3 border-t border-zinc-100 py-1.5 pl-4 pr-2">
        <Plus className="h-5 w-5 shrink-0 text-zinc-400" />
        <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={`Add to ${list.title}`} placeholder="Add something to do every day" className="h-10 min-w-0 flex-1 bg-transparent text-[15px] text-zinc-800 outline-none placeholder:text-zinc-400" />
        {draft.trim() && <Button size="sm" variant="primary" type="submit" disabled={add.isPending}>Add</Button>}
      </form>

      {open && <DailyItemSheet key={open.id} item={open} list={list} onClose={() => setEditing(null)} />}
      {settings && <DailyListSheet list={list} today={today} onClose={() => setSettings(false)} />}
    </Card>
  )
}

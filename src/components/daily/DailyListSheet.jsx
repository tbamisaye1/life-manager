import { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { Button, Input, Label, Sheet } from '../ui'
import { dayText } from '../../lib/daily'
import { useDailyRule, useDeleteDailyTask, useEditDailyTask } from '../../hooks/useDaily'
import { WeekdayPicker } from './WeekdayPicker'

/** Settings for a whole list. Every change saves as you make it. */
export function DailyListSheet({ list, today, onClose }) {
  const [title, setTitle] = useState(list.title)
  const [date, setDate] = useState('')
  const [confirming, setConfirming] = useState(false)
  const edit = useEditDailyTask()
  const rule = useDailyRule()
  const remove = useDeleteDailyTask()
  const error = edit.error || rule.error || remove.error
  const coming = list.days_off.filter((d) => d >= today)
  const rename = () => title.trim() && title.trim() !== list.title && edit.mutate({ id: list.id, title: title.trim() })

  return (
    <Sheet
      title="List settings" onClose={() => { rename(); onClose() }}
      footer={(
        <div className="flex gap-2">
          <Button variant="danger" className="mr-auto" onClick={() => (confirming ? remove.mutate(list.id, { onSuccess: onClose }) : setConfirming(true))}>
            <Trash2 className="h-4 w-4" /> {confirming ? 'Delete list and history?' : 'Delete list'}
          </Button>
          <Button variant="primary" onClick={() => { rename(); onClose() }}>Done</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</p>}
        <div>
          <Label htmlFor="list-title">Name</Label>
          <Input id="list-title" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={rename} />
        </div>
        <div>
          <Label>Days</Label>
          <WeekdayPicker value={list.weekdays} onChange={(weekdays) => rule.mutate({ id: list.id, weekdays })} />
        </div>
        <div>
          <Label htmlFor="list-off">Days off</Label>
          <div className="flex gap-2">
            <Input id="list-off" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
            <Button disabled={!date || rule.isPending} onClick={() => rule.mutate({ id: list.id, off: date }, { onSuccess: () => setDate('') })}>Add</Button>
          </div>
          {coming.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {coming.map((d) => (
                <button key={d} type="button" aria-label={`Remove day off ${dayText(d)}`} onClick={() => rule.mutate({ id: list.id, on: d })} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-zinc-100 px-3 text-[13px] text-zinc-700 hover:bg-zinc-200 focus-ring">
                  {dayText(d)} <X className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>
          )}
          <p className="mt-2 text-[13px] text-zinc-500">Days off don&apos;t count towards your average.</p>
        </div>
        <div>
          <Label htmlFor="list-until">Ends on (optional)</Label>
          <div className="flex gap-2">
            <Input id="list-until" type="date" value={list.until || ''} onChange={(e) => rule.mutate({ id: list.id, until: e.target.value })} />
            {list.until && <Button className="shrink-0" onClick={() => rule.mutate({ id: list.id, until: '' })}>No end</Button>}
          </div>
        </div>
      </div>
    </Sheet>
  )
}

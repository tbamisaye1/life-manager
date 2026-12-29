import { useState } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { Button, Input, Label, Sheet, Textarea } from '../ui'
import { useDailyOrder, useDailyRule, useDeleteDailyTask, useEditDailyTask } from '../../hooks/useDaily'
import { WeekdayPicker } from './WeekdayPicker'

/** Change one thing on the list: its name, notes, days and place. */
export function DailyItemSheet({ item, list, onClose }) {
  const [title, setTitle] = useState(item.title)
  const [notes, setNotes] = useState(item.notes)
  const [weekdays, setWeekdays] = useState(item.weekdays)
  const [confirming, setConfirming] = useState(false)
  const edit = useEditDailyTask()
  const rule = useDailyRule()
  const order = useDailyOrder()
  const remove = useDeleteDailyTask()
  const ids = list.items.map((i) => i.id)
  const at = ids.indexOf(item.id)
  const error = edit.error || rule.error || order.error || remove.error

  const move = (by) => {
    const next = [...ids]
    next.splice(at + by, 0, ...next.splice(at, 1))
    order.mutate({ id: list.id, ids: next })
  }
  const save = async () => {
    try {
      if (title.trim() !== item.title || notes !== item.notes) await edit.mutateAsync({ id: item.id, title: title.trim(), notes })
      if (String(weekdays) !== String(item.weekdays)) await rule.mutateAsync({ id: item.id, weekdays })
      onClose()
    } catch { /* shown below */ }
  }

  return (
    <Sheet
      title="Edit item" onClose={onClose}
      footer={(
        <div className="flex gap-2">
          <Button variant="danger" className="mr-auto" onClick={() => (confirming ? remove.mutate(item.id, { onSuccess: onClose }) : setConfirming(true))}>
            <Trash2 className="h-4 w-4" /> {confirming ? 'Delete for good?' : 'Delete'}
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save} disabled={!title.trim() || edit.isPending || rule.isPending}>Save</Button>
        </div>
      )}
    >
      <div className="space-y-5">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error.message}</p>}
        <div>
          <Label htmlFor="daily-title">Name</Label>
          <Input id="daily-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        {!list.single && (
          <>
            <div>
              <Label>Days</Label>
              <WeekdayPicker value={weekdays} onChange={setWeekdays} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => move(-1)} disabled={at <= 0 || order.isPending}><ArrowUp className="h-4 w-4" /> Move up</Button>
              <Button onClick={() => move(1)} disabled={at < 0 || at >= ids.length - 1 || order.isPending}><ArrowDown className="h-4 w-4" /> Move down</Button>
            </div>
          </>
        )}
        <div>
          <Label htmlFor="daily-notes">Notes</Label>
          <Textarea id="daily-notes" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Links, what to work on next…" />
        </div>
      </div>
    </Sheet>
  )
}

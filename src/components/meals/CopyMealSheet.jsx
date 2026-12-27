import { useState } from 'react'
import { Button, Sheet } from '../ui'
import { SLOTS, dayLabel, shiftDay } from '../../lib/meals'
import { useCopyMeal } from '../../hooks/useMeals'
import { FieldLabel, Problem, inputClass } from './bits'

export function CopyMealSheet({ date, slot, name, onClose }) {
  const [to, setTo] = useState(shiftDay(date, 1))
  const [toSlot, setToSlot] = useState(slot)
  const copy = useCopyMeal()
  return (
    <Sheet
      title={`Copy ${name}`} onClose={onClose}
      footer={<Button variant="primary" className="h-11 w-full" disabled={!to || copy.isPending} onClick={() => copy.mutate({ from_date: date, from_slot: slot, to_date: to, to_slot: toSlot }, { onSuccess: onClose })}>{copy.isPending ? 'Copying…' : `Copy to ${to ? dayLabel(to) : 'a day'}`}</Button>}
    >
      <Problem error={copy.error} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><FieldLabel htmlFor="copy-day">Day</FieldLabel><input id="copy-day" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <div><FieldLabel htmlFor="copy-slot">Meal</FieldLabel><select id="copy-slot" className={inputClass} value={toSlot} onChange={(e) => setToSlot(e.target.value)}>{SLOTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
      </div>
      <p className="mt-3 text-[13px] text-zinc-500">This replaces what's planned there. Anything already logged is left alone.</p>
    </Sheet>
  )
}

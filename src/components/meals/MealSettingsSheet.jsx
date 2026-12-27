import { useState } from 'react'
import { Button, Sheet } from '../ui'
import { useSaveMealSettings } from '../../hooks/useMeals'
import { FieldLabel, NumberField, Problem, inputClass } from './bits'

export function MealSettingsSheet({ settings, onClose }) {
  const [f, setF] = useState(settings)
  const save = useSaveMealSettings()
  return (
    <Sheet
      title="Targets and start date" onClose={onClose}
      footer={<Button variant="primary" className="h-11 w-full" disabled={!(f.kcal > 0) || !(f.protein > 0) || save.isPending} onClick={() => save.mutate(f, { onSuccess: onClose })}>{save.isPending ? 'Saving…' : 'Save'}</Button>}
    >
      <Problem error={save.error} />
      <div className="grid grid-cols-2 gap-3">
        <div><FieldLabel htmlFor="t-k">Calories a day</FieldLabel><NumberField id="t-k" label="Calorie target" className="w-full" value={f.kcal} onChange={(kcal) => setF({ ...f, kcal })} unit="kcal" /></div>
        <div><FieldLabel htmlFor="t-p">Protein a day</FieldLabel><NumberField id="t-p" label="Protein target" className="w-full" value={f.protein} onChange={(protein) => setF({ ...f, protein })} unit="g" /></div>
        <div className="col-span-2"><FieldLabel htmlFor="t-s">My repeating week starts on</FieldLabel><input id="t-s" type="date" className={inputClass} value={f.start_date || ''} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></div>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed text-zinc-500">Targets are estimates and only change when you change them. Training never adds or removes calories. Days before the start date have nothing planned.</p>
    </Sheet>
  )
}

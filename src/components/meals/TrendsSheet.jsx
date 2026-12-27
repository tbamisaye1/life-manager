import { useState } from 'react'
import { Button, Checkbox, ErrorState, Loading, Sheet } from '../ui'
import { dayKey, dayLabel, gramText, kcalText, roundHalfUp } from '../../lib/meals'
import { useMealDay, useMealHistory, useSaveCheckin } from '../../hooks/useMeals'
import { Chip, FieldLabel, NumberField, Problem } from './bits'

function CheckinForm({ day }) {
  const c = day.checkin || {}
  const [f, setF] = useState({ weight_kg: c.weight_kg ?? null, waist_cm: c.waist_cm ?? null, body_fat_pct: c.body_fat_pct ?? null, recovery: c.recovery ?? null, complete: Boolean(c.complete) })
  const save = useSaveCheckin()
  const field = (k, label, unit) => <div><FieldLabel htmlFor={`c-${k}`}>{label}</FieldLabel><NumberField id={`c-${k}`} label={label} className="w-full" value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} unit={unit} placeholder="–" /></div>
  return (
    <section className="border-t border-zinc-100 pt-4">
      <h3 className="mb-2 text-sm font-semibold text-zinc-900">Check in for {dayLabel(day.date, 'EEE d MMM')} <span className="font-normal text-zinc-500">(optional)</span></h3>
      <Problem error={save.error} />
      <div className="grid grid-cols-3 gap-2">{field('weight_kg', 'Weight', 'kg')}{field('waist_cm', 'Waist', 'cm')}{field('body_fat_pct', 'Measured fat', '%')}</div>
      <p className="mb-1 mt-3 text-[13px] font-medium text-zinc-600">How recovered do you feel?</p>
      <div className="grid grid-cols-5 gap-1.5">{[1, 2, 3, 4, 5].map((n) => <Chip key={n} className="px-1" active={f.recovery === n} onClick={() => setF({ ...f, recovery: f.recovery === n ? null : n })}>{n === 1 ? '1 low' : n === 5 ? '5 great' : n}</Chip>)}</div>
      <label className="mt-2 flex min-h-11 items-center gap-3 text-sm text-zinc-700"><Checkbox checked={f.complete} onChange={(complete) => setF({ ...f, complete })} className="h-5 w-5" label="I logged everything I ate" /> I logged everything I ate this day</label>
      <Button className="mt-1 h-11 w-full" disabled={save.isPending} onClick={() => save.mutate({ date: day.date, ...f })}>{save.isPending ? 'Saving…' : save.isSuccess ? 'Saved' : 'Save check-in'}</Button>
    </section>
  )
}

const one = (v, unit) => (v == null ? '–' : `${roundHalfUp(v, 1)} ${unit}`)

/** Three weeks side by side in words and numbers. It reports; it never prescribes. */
export function TrendsSheet({ date, onClose }) {
  const { data, isError, refetch } = useMealHistory(dayKey())
  const { data: day } = useMealDay(date)
  return (
    <Sheet title="Trends" subtitle="Averages only use days you finished logging" onClose={onClose}>
      {isError ? <ErrorState message="Couldn't load your trends" onRetry={refetch} /> : !data ? <Loading /> : (
        <div className="space-y-3 pb-4">
          {[...data].reverse().map((w, n) => (
            <section key={w.start} className="rounded-xl border border-zinc-200 p-3">
              <div className="flex items-baseline justify-between gap-2"><h3 className="text-sm font-semibold text-zinc-900">{n === 0 ? 'This week' : `Week of ${dayLabel(w.start, 'd MMM')}`}</h3><p className="text-[13px] text-zinc-500">{w.complete} full, {w.incomplete} part, {w.not_logged} not logged</p></div>
              <p className="mt-1 text-[15px] tabular-nums text-zinc-800">{w.kcal == null ? 'No complete days yet' : <><span className="font-semibold">{kcalText(w.kcal)}</span> and <span className="font-semibold">{gramText(w.protein)}</span> protein a day</>}</p>
              <dl className="mt-2 grid grid-cols-4 gap-2 text-[13px]">
                {[['Weight', one(w.weight_kg, 'kg')], ['Waist', one(w.waist_cm, 'cm')], ['Workouts', w.workouts], ['Recovery', w.recovery == null ? '–' : `${roundHalfUp(w.recovery, 1)} of 5`]].map(([k, v]) => <div key={k}><dt className="text-zinc-500">{k}</dt><dd className="font-medium tabular-nums text-zinc-800">{v}</dd></div>)}
              </dl>
            </section>
          ))}
        </div>
      )}
      {day && <CheckinForm key={day.date} day={day} />}
    </Sheet>
  )
}

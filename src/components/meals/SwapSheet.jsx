import { useState } from 'react'
import { Clock, Star } from 'lucide-react'
import { Badge, Button, Loading, Sheet } from '../ui'
import { cn } from '../../lib/cn'
import { allOnHand, gramText, kcalText, mealOptions, missingFoods, needsOilAnswer, portionSummary, roundHalfUp } from '../../lib/meals'
import { usePlanSlot } from '../../hooks/useMeals'
import { Chip, Problem } from './bits'

const FILTERS = [
  { key: 'quick', label: 'Quick', test: (o) => o.minutes <= 15 },
  { key: 'protein', label: 'Most protein', sort: (a, b) => b.totals.protein - a.totals.protein },
  { key: 'light', label: 'Lower calories', sort: (a, b) => a.totals.kcal - b.totals.kcal },
  { key: 'fav', label: 'Favourites', test: (o) => o.favourite },
  { key: 'have', label: 'Food on hand', test: (o) => allOnHand(o.items) },
]
const signed = (v, dp, unit) => { const n = roundHalfUp(Math.abs(v), dp); return n === 0 ? null : `${v > 0 ? '+' : '−'}${n.toLocaleString('en-GB')} ${unit}` }
const change = (kcal, protein) => [signed(kcal, 0, 'kcal'), signed(protein, 1, 'g protein')].filter(Boolean).join(', ') || 'Same calories and protein'

function Option({ option: o, slot, day, open, onOpen, onUse, onPortions, busy }) {
  const current = o.id === slot.recipe_id && o.variant_id === slot.variant_id
  const missing = missingFoods(o.items)
  const dk = o.totals.kcal - (slot.planned.kcal || 0)
  const dp = o.totals.protein - (slot.planned.protein || 0)
  const after = { kcal: day.totals.forecast.kcal - (slot.left.kcal || 0) + o.totals.kcal, protein: day.totals.forecast.protein - (slot.left.protein || 0) + o.totals.protein }
  return (
    <li className={cn('rounded-xl border', open ? 'border-accent-200 bg-accent-50/40' : 'border-zinc-200')}>
      <button type="button" aria-expanded={open} onClick={onOpen} className="block w-full rounded-xl px-3 py-3 text-left focus-ring">
        <span className="flex items-start justify-between gap-2">
          <span className="text-[15px] font-semibold leading-snug text-zinc-900">{o.title}{o.favourite ? <Star aria-label="Favourite" className="ml-1 inline h-3.5 w-3.5 fill-amber-400 text-amber-400" /> : null}</span>
          {current && <Badge tone="accent" className="shrink-0">Planned</Badge>}
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500">{portionSummary(o.items)}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm tabular-nums text-zinc-800">
          <span className="font-semibold">{kcalText(o.totals.kcal)} · {gramText(o.totals.protein)} protein</span>
          <span className="inline-flex items-center gap-1 text-[13px] text-zinc-500"><Clock className="h-3.5 w-3.5" /> {o.minutes} min</span>
        </span>
        {!current && <span className="mt-0.5 block text-[13px] tabular-nums text-zinc-500">{change(dk, dp)}<br />Day would be {kcalText(after.kcal)}, {gramText(after.protein)}</span>}
        {missing.length > 0
          ? <span className="mt-0.5 block text-[13px] font-medium text-amber-700">Missing: {missing.map((i) => i.name.toLowerCase()).join(', ')}</span>
          : allOnHand(o.items) && <span className="mt-0.5 block text-[13px] font-medium text-emerald-700">Everything is in</span>}
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-2 px-3 pb-3">
          <Button variant="primary" className="col-span-2 h-11" disabled={busy || current} onClick={() => (needsOilAnswer(o.items) ? onPortions(o) : onUse(o))}>{busy ? 'Saving…' : current ? 'Already planned' : 'Use this meal'}</Button>
          <Button className="h-11 px-2" onClick={() => onPortions(o)}>Try other portions</Button>
          <Button className="h-11 px-2" onClick={() => onPortions(o, { tab: 'cook' })}>View recipe</Button>
          {missing.map((i) => <Button key={i.key} className="col-span-2 h-11 px-2" onClick={() => onPortions(o, { substitute: i.key })}>Substitute the {i.name.toLowerCase()}</Button>)}
        </div>
      )}
    </li>
  )
}

/** Choose a different meal. Changes the plan only; nothing is marked as eaten. */
export function SwapSheet({ day, slot, library, onClose, onPortions }) {
  const [filter, setFilter] = useState(null)
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState(null)
  const plan = usePlanSlot()
  if (!library) return <Sheet title="Swap" onClose={onClose}><Loading /></Sheet>

  const f = FILTERS.find((x) => x.key === filter)
  let options = mealOptions(library.recipes).filter((o) => (all || o.slots.includes(slot.type)) && (!f?.test || f.test(o)))
  if (f?.sort) options = [...options].sort(f.sort)

  return (
    <Sheet title={`Swap ${slot.label.toLowerCase()}`} subtitle={`Now: ${slot.name}, ${kcalText(slot.planned.kcal)}`} onClose={onClose}>
      <Problem error={plan.error} />
      <div className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map((x) => <Chip key={x.key} active={filter === x.key} onClick={() => setFilter(filter === x.key ? null : x.key)}>{x.label}</Chip>)}
        <Chip active={all} onClick={() => setAll(!all)}>All meals</Chip>
      </div>
      <ul className="space-y-2">
        {options.map((o) => (
          <Option
            key={o.uid} option={o} slot={slot} day={day} open={open === o.uid} busy={plan.isPending}
            onOpen={() => setOpen(open === o.uid ? null : o.uid)}
            onUse={() => plan.mutate({ date: day.date, slot: slot.slot, recipe_id: o.id, variant_id: o.variant_id }, { onSuccess: onClose })}
            onPortions={onPortions}
          />
        ))}
      </ul>
      {!options.length && (
        <p className="py-8 text-center text-sm text-zinc-500">
          {filter === 'have' ? 'No meal has every ingredient counted as in. Tick what you have in Week, then Groceries.' : filter === 'fav' ? 'No favourites yet. Open a meal and tap its star.' : 'Nothing matches that filter.'}
        </p>
      )}
    </Sheet>
  )
}

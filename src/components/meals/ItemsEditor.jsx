import { useState } from 'react'
import { Plus } from 'lucide-react'
import { cleanNumber, hiddenOil, itemFromFood, needsOilAnswer, roundHalfUp, separateOil, sumItems } from '../../lib/meals'
import { useSaveFood } from '../../hooks/useMeals'
import { Chip, NumberField, Problem, Totals, inputClass } from './bits'
import { FoodPicker } from './FoodPicker'
import { ItemRow } from './ItemRow'

/** Asked once, whenever a dish that already contains oil sits next to a separate oil amount. */
function OilQuestion({ items, onChange }) {
  const [left, setLeft] = useState(separateOil(items))
  const answer = (qty) => onChange(items.map((i) => (i.is_oil ? { ...i, qty, oil_ok: true } : i)))
  return (
    <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
      <p className="text-sm font-medium text-amber-900">How much separate oil is still on this plate?</p>
      <p className="mt-0.5 text-[13px] text-amber-800">
        The family pot already includes about {roundHalfUp(hiddenOil(items), 1)} g of oil in this portion. This meal also counts {cleanNumber(separateOil(items))} g on its own.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Chip onClick={() => answer(0)}>None, 0 g</Chip>
        <NumberField label="Separate oil left" value={left} onChange={setLeft} unit="g" className="w-24" />
        <Chip disabled={left == null} onClick={() => answer(left)}>Use this</Chip>
      </div>
    </div>
  )
}

/** Weigh your usual scoop once; after that it's one tap. */
function MeasureForm({ item, onDone }) {
  const [name, setName] = useState('My scoop')
  const [qty, setQty] = useState(null)
  const save = useSaveFood()
  return (
    <div className="mb-3 rounded-xl border border-accent-200 bg-accent-50 p-3">
      <p className="mb-2 text-sm font-medium text-zinc-900">Weigh one level scoop, spoon, bowl or tin of {item.name.toLowerCase()}</p>
      <Problem error={save.error} />
      <div className="flex gap-2">
        <input aria-label="Name of the measure" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        <NumberField label="Weight of one" value={qty} onChange={setQty} unit={item.unit} className="w-28 shrink-0" />
      </div>
      <div className="mt-2 flex gap-2">
        <Chip disabled={!(qty > 0) || !name.trim() || save.isPending} onClick={() => {
          const measures = [...(item.measures || []), { name: name.trim(), qty }]
          save.mutate({ id: item.food_id, measures }, { onSuccess: () => onDone(measures) })
        }}>{save.isPending ? 'Saving…' : 'Save'}</Chip>
        <Chip onClick={() => onDone(null)}>Cancel</Chip>
      </div>
    </div>
  )
}

/** Editable ingredient list with live totals. Used for servings, logs, recipes and pots. */
export function ItemsEditor({ items, onChange, foods, scale = true, noPots = false, startReplacing = null, hideTotals = false }) {
  const [open, setOpen] = useState(null)
  const [picking, setPicking] = useState(startReplacing ? { replace: startReplacing } : null)
  const [measuring, setMeasuring] = useState(null)
  const setItem = (next) => onChange(items.map((i) => (i.key === next.key ? next : i)))
  const pick = (picked) => {
    const next = picked.key ? picked : itemFromFood(picked)
    onChange(picking.replace ? items.map((i) => (i.key === picking.replace ? next : i)) : [...items, next])
    setOpen(next.key)
    setPicking(null)
  }

  return (
    <div>
      {needsOilAnswer(items) && <OilQuestion items={items} onChange={onChange} />}
      {measuring && <MeasureForm item={measuring} onDone={(measures) => { if (measures) setItem({ ...items.find((i) => i.key === measuring.key), measures }); setMeasuring(null) }} />}

      {scale && items.length > 1 && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="mr-auto text-[13px] text-zinc-500">Whole meal</span>
          {[[0.5, 'Half'], [1, 'Normal'], [1.5, '1.5×'], [2, 'Double']].map(([m, label]) => (
            <Chip key={m} className="px-2.5" active={items.every((i) => i.qty === i.base * m)} onClick={() => onChange(items.map((i) => ({ ...i, qty: i.base * m })))}>{label}</Chip>
          ))}
        </div>
      )}

      <div className="-mx-2 divide-y divide-zinc-100">
        {items.map((i) => (
          <ItemRow
            key={i.key} item={i} open={open === i.key} onToggle={() => setOpen(open === i.key ? null : i.key)}
            onChange={setItem} onRemove={() => onChange(items.filter((x) => x.key !== i.key))}
            onReplace={() => setPicking({ replace: i.key })} onMeasure={setMeasuring}
          />
        ))}
      </div>
      {!items.length && <p className="py-4 text-center text-sm text-zinc-500">No ingredients yet.</p>}

      <div className="mt-2 flex items-center justify-between gap-3">
        <Chip onClick={() => setPicking({})}><Plus className="h-4 w-4" /> Add ingredient</Chip>
        {!hideTotals && <Totals totals={sumItems(items.filter((i) => i.qty != null))} className="text-right text-sm font-semibold text-zinc-900" />}
      </div>

      {picking && (
        <FoodPicker
          foods={noPots ? foods.filter((f) => !f.pot) : foods}
          title={picking.replace ? `Instead of ${items.find((i) => i.key === picking.replace)?.name.toLowerCase() || 'this'}` : 'Add an ingredient'}
          onPick={pick} onClose={() => setPicking(null)}
        />
      )}
    </div>
  )
}

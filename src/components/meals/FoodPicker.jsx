import { useState } from 'react'
import { PencilLine } from 'lucide-react'
import { Sheet } from '../ui'
import { foodLine, newKey } from '../../lib/meals'
import { useSaveFood } from '../../hooks/useMeals'
import { Chip, FieldLabel, NumberField, Problem, inputClass } from './bits'

/** Type in something that isn't saved: portion, kcal, protein. Stored as an estimate. */
export function ManualItem({ name: startName = '', onAdd, addLabel = 'Add' }) {
  const [f, setF] = useState({ name: startName, qty: 1, unit: 'each', kcal: null, protein: null, carbs: null, fat: null, fibre: null })
  const [more, setMore] = useState(false)
  const [label, setLabel] = useState(false)
  const [keep, setKeep] = useState(false)
  const save = useSaveFood()
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const ok = f.name.trim() && f.qty > 0 && f.kcal != null
  const add = () => {
    const item = { ...f, name: f.name.trim(), state: '', unit_label: f.unit === 'each' ? 'serving' : '', ref_qty: f.qty, source: label ? 'label' : 'estimate', key: newKey(), base: f.qty }
    if (!keep) return onAdd(item)
    const { qty, key: _k, base: _b, ...food } = item
    save.mutate(food, { onSuccess: ({ id, library }) => {
      const saved = library.foods.find((x) => x.id === id)
      const { id: _i, ...rest } = saved
      onAdd({ ...rest, food_id: id, key: newKey(), qty, base: qty })
    } })
  }
  return (
    <div className="space-y-3">
      <Problem error={save.error} />
      <div><FieldLabel htmlFor="mi-name">What was it?</FieldLabel><input id="mi-name" className={inputClass} value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Slice of pizza" /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><FieldLabel htmlFor="mi-qty">Portion</FieldLabel><NumberField id="mi-qty" label="Portion" className="w-full" value={f.qty} onChange={set('qty')} /></div>
        <div>
          <FieldLabel htmlFor="mi-unit">Measured in</FieldLabel>
          <select id="mi-unit" className={inputClass} value={f.unit} onChange={(e) => set('unit')(e.target.value)}><option value="each">servings</option><option value="g">grams</option><option value="ml">millilitres</option></select>
        </div>
        <div><FieldLabel htmlFor="mi-kcal">Calories in that portion</FieldLabel><NumberField id="mi-kcal" label="Calories" className="w-full" value={f.kcal} onChange={set('kcal')} unit="kcal" /></div>
        <div><FieldLabel htmlFor="mi-protein">Protein</FieldLabel><NumberField id="mi-protein" label="Protein" className="w-full" value={f.protein} onChange={set('protein')} unit="g" placeholder="unknown" /></div>
        {more && ['carbs', 'fat', 'fibre'].map((n) => <div key={n}><FieldLabel htmlFor={`mi-${n}`}>{n[0].toUpperCase() + n.slice(1)}</FieldLabel><NumberField id={`mi-${n}`} label={n} className="w-full" value={f[n]} onChange={set(n)} unit="g" placeholder="unknown" /></div>)}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Chip active={!label} onClick={() => setLabel(false)}>It's an estimate</Chip>
        <Chip active={label} onClick={() => setLabel(true)}>From the label</Chip>
        <Chip active={more} onClick={() => setMore(!more)}>Carbs, fat, fibre</Chip>
        <Chip active={keep} onClick={() => setKeep(!keep)}>Save to my foods</Chip>
      </div>
      <button type="button" disabled={!ok || save.isPending} onClick={add} className="h-11 w-full rounded-lg bg-accent-600 text-sm font-medium text-white hover:bg-accent-700 focus-ring disabled:opacity-50">{save.isPending ? 'Saving…' : addLabel}</button>
    </div>
  )
}

export function FoodList({ foods, onPick, recent = [] }) {
  const [q, setQ] = useState('')
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = foods.filter((f) => words.every((w) => `${f.name} ${f.state} ${f.barcode}`.toLowerCase().includes(w)))
  const row = (f) => (
    <button key={f.id} type="button" onClick={() => onPick(f)} className="block min-h-12 w-full rounded-lg px-2 py-2 text-left hover:bg-zinc-50 focus-ring">
      <span className="block text-sm font-medium text-zinc-900">{f.name}{f.state && <span className="font-normal text-zinc-500">, {f.state}</span>}</span>
      <span className="block text-[13px] tabular-nums text-zinc-500">{foodLine(f)}{f.on_hand === 0 && <span className="text-amber-700"> · none in</span>}</span>
    </button>
  )
  return (
    <div>
      <input aria-label="Search foods" className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search foods or barcode" />
      {!q && recent.length > 0 && <><p className="mt-4 px-2 text-[13px] font-medium text-zinc-500">Recent</p><div className="-mx-2">{recent.map(row)}</div><p className="mt-3 px-2 text-[13px] font-medium text-zinc-500">All foods</p></>}
      <div className="-mx-2 mt-1">{hits.map(row)}</div>
      {!hits.length && <p className="py-4 text-center text-sm text-zinc-500">No saved food matches “{q}”.</p>}
    </div>
  )
}

export function FoodPicker({ foods, title, onPick, onClose }) {
  const [manual, setManual] = useState(false)
  return (
    <Sheet title={title} onClose={onClose} actions={<Chip active={manual} onClick={() => setManual(!manual)}><PencilLine className="h-4 w-4" /> Type it in</Chip>}>
      {manual ? <ManualItem onAdd={onPick} /> : <FoodList foods={foods} onPick={onPick} />}
    </Sheet>
  )
}

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button, IconButton, Sheet } from '../ui'
import { cn } from '../../lib/cn'
import { cleanNumber, gramText, kcalText, newKey, nutrientOf, sumItems, toStored, withBase } from '../../lib/meals'
import { useSaveFood } from '../../hooks/useMeals'
import { Chip, FieldLabel, NumberField, Problem, Totals, inputClass } from './bits'
import { ItemsEditor } from './ItemsEditor'

const BLANK = { name: '', state: '', unit: 'g', unit_label: '', ref_qty: 100, kcal: null, protein: null, carbs: null, fat: null, fibre: null, source: 'label', barcode: '', notes: '', measures: [], buy_yield: 1, buy_state: '', pack_qty: null, on_hand: null, bone_in: 0 }
const EDITABLE = Object.keys(BLANK)
const Section = ({ title, hint, children }) => <section className="border-t border-zinc-100 pt-4"><h3 className="text-sm font-semibold text-zinc-900">{title}</h3>{hint && <p className="mb-2 mt-0.5 text-[13px] text-zinc-500">{hint}</p>}<div className={cn(!hint && 'mt-2')}>{children}</div></section>

/** Your label against the number the app started with. */
function Difference({ food, original, onRestore }) {
  if (!original || original.unit !== food.unit || !(food.ref_qty > 0) || food.kcal == null) return null
  const at = { ...original, qty: food.ref_qty }
  const dk = food.kcal - nutrientOf(at, 'kcal')
  const dp = (food.protein ?? 0) - nutrientOf(at, 'protein')
  if (Math.abs(dk) < 0.05 && Math.abs(dp) < 0.05) return <p className="mt-2 text-[13px] text-zinc-500">Same as the starting estimate.</p>
  return (
    <p className="mt-2 text-[13px] text-zinc-600">
      Starting estimate: {kcalText(nutrientOf(at, 'kcal'))}, {gramText(nutrientOf(at, 'protein'))} protein. Yours is {dk >= 0 ? '+' : '−'}{cleanNumber(Math.abs(dk))} kcal, {dp >= 0 ? '+' : '−'}{cleanNumber(Math.abs(dp))} g.{' '}
      <button type="button" className="font-medium text-accent-600 hover:underline focus-ring" onClick={onRestore}>Use the estimate</button>
    </p>
  )
}

/** Add or edit a food, a pack label, or a family pot. */
export function FoodEditor({ food, library, pot: isNewPot = false, onClose }) {
  const isPot = isNewPot || Boolean(food?.pot)
  const [f, setF] = useState(() => (food ? { ...food } : { ...BLANK, ...(isPot ? { state: 'family pot', source: 'estimate' } : {}) }))
  const [items, setItems] = useState(() => withBase((food?.pot?.items || []).map((i) => {
    const src = library.foods.find((x) => x.id === i.food_id)
    if (!src) return i
    const { id, pot: _p, ...rest } = src
    return { ...rest, ...i, food_id: id }
  })))
  const [cooked, setCooked] = useState(food?.pot?.cooked_weight ?? null)
  const [portions, setPortions] = useState(food?.pot?.portions ?? (isPot ? 6 : null))
  const [confirming, setConfirming] = useState(false)
  const save = useSaveFood()
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }))
  const text = (k, label, props) => <div><FieldLabel htmlFor={`f-${k}`}>{label}</FieldLabel><input id={`f-${k}`} className={inputClass} value={f[k] || ''} onChange={(e) => set(k)(e.target.value)} {...props} /></div>
  const num = (k, label, unit, placeholder) => <div><FieldLabel htmlFor={`f-${k}`}>{label}</FieldLabel><NumberField id={`f-${k}`} label={label} className="w-full" value={f[k]} onChange={set(k)} unit={unit} placeholder={placeholder} /></div>

  const potTotals = sumItems(items.filter((i) => i.qty != null))
  const share = (v, n) => (v == null || !(n > 0) ? null : v / n)
  const body = () => {
    const out = Object.fromEntries(EDITABLE.map((k) => [k, f[k]]))
    if (food && f.on_hand === food.on_hand) delete out.on_hand // leave the stock count's date alone
    if (!isPot) return out
    for (const k of ['unit', 'unit_label', 'ref_qty', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'measures', 'buy_yield', 'buy_state', 'pack_qty']) delete out[k]
    return { ...out, pot: { items: toStored(items.filter((i) => i.qty > 0)), cooked_weight: cooked, portions } }
  }
  const ok = f.name.trim() && (isPot ? items.some((i) => i.qty > 0) && items.every((i) => i.qty != null) && (cooked > 0 || portions > 0) : f.ref_qty > 0 && f.kcal != null && f.measures.every((m) => m.qty > 0) && f.buy_yield > 0)
  const submit = (asNew) => save.mutate({ ...body(), ...(food && !asNew ? { id: food.id } : {}), ...(asNew ? { name: `${f.name.trim()}${f.name.trim() === food?.name ? ' (new)' : ''}` } : {}) }, { onSuccess: onClose })
  const each = f.unit === 'each'

  return (
    <Sheet
      title={food ? `Edit ${food.name.toLowerCase()}` : isPot ? 'New family pot' : 'New food'} onClose={onClose}
      footer={(
        <div>
          <Problem error={save.error} />
          {confirming ? (
            <div className="flex items-center gap-2"><p className="flex-1 text-sm text-zinc-700">Remove it from your foods? Past logs keep it.</p><Button className="h-11" onClick={() => setConfirming(false)}>Keep</Button><Button variant="danger" className="h-11" onClick={() => save.mutate({ id: food.id, archived: true }, { onSuccess: onClose })}>Remove</Button></div>
          ) : (
            <div className="flex gap-2">
              {food && <Button variant="ghost" className="h-11 px-3 text-red-600" onClick={() => setConfirming(true)}>Remove</Button>}
              {food && <Button className="h-11" disabled={!ok || save.isPending} onClick={() => submit(true)}>Save as new</Button>}
              <Button variant="primary" className="h-11 flex-1" disabled={!ok || save.isPending} onClick={() => submit(false)}>{save.isPending ? 'Saving…' : 'Save'}</Button>
            </div>
          )}
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">{text('name', 'Name', { placeholder: isPot ? 'Sunday jollof' : 'Tesco oats' })}{!isPot && text('state', 'State', { placeholder: 'cooked, dry, drained…' })}</div>

        {isPot ? (
          <>
            <Section title="What went in" hint="Include all the oil you used. It's counted once, spread through the pot.">
              <ItemsEditor items={items} onChange={setItems} foods={library.foods} noPots scale={false} hideTotals />
              <p className="mt-2 text-sm text-zinc-600">Whole pot: <Totals totals={potTotals} className="font-semibold text-zinc-900" /></p>
            </Section>
            <Section title="How much it made" hint="Weigh the cooked food without the pot. If you can't, split it into equal portions.">
              <div className="grid grid-cols-2 gap-3">
                <div><FieldLabel htmlFor="p-w">Cooked weight</FieldLabel><NumberField id="p-w" label="Cooked weight" className="w-full" value={cooked} onChange={setCooked} unit="g" placeholder="not weighed" /></div>
                <div><FieldLabel htmlFor="p-n">Equal portions</FieldLabel><NumberField id="p-n" label="Equal portions" className="w-full" value={portions} onChange={setPortions} /></div>
              </div>
              <p className="mt-2 text-sm text-zinc-600">
                {cooked > 0 && <>Per 100 g: <span className="font-semibold tabular-nums text-zinc-900">{kcalText(share(potTotals.kcal, cooked / 100))}, {gramText(share(potTotals.protein, cooked / 100))} protein</span>. </>}
                {portions > 0 && <>Per portion{cooked > 0 ? ` (${cleanNumber(cooked / portions)} g)` : ''}: <span className="font-semibold tabular-nums text-zinc-900">{kcalText(share(potTotals.kcal, portions))}, {gramText(share(potTotals.protein, portions))} protein</span>.</>}
              </p>
            </Section>
          </>
        ) : (
          <>
            <Section title="Nutrition" hint="Copy these from the pack for the state you weigh it in. Leave blank anything you don't know.">
              <div className="grid grid-cols-2 gap-3">
                <div><FieldLabel htmlFor="f-ref">Numbers are for</FieldLabel><NumberField id="f-ref" label="Reference amount" className="w-full" value={f.ref_qty} onChange={set('ref_qty')} /></div>
                <div><FieldLabel htmlFor="f-unit">Measured in</FieldLabel><select id="f-unit" className={inputClass} value={f.unit} onChange={(e) => setF((x) => ({ ...x, unit: e.target.value, ref_qty: e.target.value === 'each' ? 1 : x.unit === 'each' ? 100 : x.ref_qty }))}><option value="g">grams (g)</option><option value="ml">millilitres (ml)</option><option value="each">whole items</option></select></div>
                {each && <div className="col-span-2">{text('unit_label', 'One item is called', { placeholder: 'egg, slice, tin' })}</div>}
                {num('kcal', 'Calories', 'kcal')}{num('protein', 'Protein', 'g', 'unknown')}{num('carbs', 'Carbs', 'g', 'unknown')}{num('fat', 'Fat', 'g', 'unknown')}{num('fibre', 'Fibre', 'g', 'unknown')}{text('barcode', 'Barcode', { inputMode: 'numeric' })}
              </div>
              <div className="mt-3 flex gap-1.5"><Chip active={f.source === 'label'} onClick={() => set('source')('label')}>From my label</Chip><Chip active={f.source !== 'label'} onClick={() => set('source')('estimate')}>Estimate</Chip></div>
              <Difference food={f} original={food?.original} onRestore={() => setF((x) => ({ ...x, ...food.original, source: 'estimate' }))} />
            </Section>
            {!each && (
              <Section title="Your measures" hint="Weigh your scoop, spoon or tin once, then use it with one tap.">
                <div className="space-y-2">
                  {f.measures.map((m, n) => (
                    <div key={m.key || n} className="flex gap-2">
                      <input aria-label="Measure name" className={inputClass} value={m.name} onChange={(e) => set('measures')(f.measures.map((x, k) => (k === n ? { ...x, name: e.target.value } : x)))} />
                      <NumberField label={`Weight of ${m.name}`} className="w-28 shrink-0" value={m.qty} unit={f.unit} onChange={(qty) => set('measures')(f.measures.map((x, k) => (k === n ? { ...x, qty } : x)))} />
                      <IconButton label={`Remove ${m.name}`} className="h-11 w-11 shrink-0" onClick={() => set('measures')(f.measures.filter((_, k) => k !== n))}><X className="h-4 w-4" /></IconButton>
                    </div>
                  ))}
                  <Chip onClick={() => set('measures')([...f.measures, { key: newKey(), name: 'My scoop', qty: null }])}><Plus className="h-4 w-4" /> Add a measure</Chip>
                </div>
              </Section>
            )}
            <Section title="Buying it" hint="Assumptions for your shopping list. They never change what you log.">
              <div className="grid grid-cols-2 gap-3">
                {num('buy_yield', `Eaten per 1 ${each ? 'bought' : `${f.unit} bought`}`)}{text('buy_state', 'Bought as', { placeholder: 'raw, dry' })}{num('pack_qty', 'Pack size', each ? '' : f.unit, 'any')}
                {num('on_hand', 'In the kitchen now', each ? '' : f.unit, 'not counted')}
              </div>
            </Section>
          </>
        )}
        <div><FieldLabel htmlFor="f-notes">Notes</FieldLabel><textarea id="f-notes" className={cn(inputClass, 'h-20 py-2')} value={f.notes} onChange={(e) => set('notes')(e.target.value)} /></div>
      </div>
    </Sheet>
  )
}

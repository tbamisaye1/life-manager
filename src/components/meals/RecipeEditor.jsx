import { useState } from 'react'
import { ArrowUp, Plus, X } from 'lucide-react'
import { Button, IconButton, Sheet } from '../ui'
import { cn } from '../../lib/cn'
import { newKey, sumItems, toStored, withBase } from '../../lib/meals'
import { useSaveRecipe } from '../../hooks/useMeals'
import { Chip, FieldLabel, NumberField, Problem, Totals, inputClass } from './bits'
import { ItemsEditor } from './ItemsEditor'

const TYPES = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']]

/** Create a recipe, or change everything about a saved one, version by version. */
export function RecipeEditor({ recipe, library, onClose }) {
  const [f, setF] = useState(() => ({ name: recipe?.name || '', slots: recipe?.slots || ['lunch'], prep_min: recipe?.prep_min ?? null, cook_min: recipe?.cook_min ?? null, time_note: recipe?.time_note || '', notes: recipe?.notes || '' }))
  const keyed = (steps) => steps.map((text) => ({ key: newKey(), text }))
  // The first version is the recipe itself; the rest are its variations.
  const [versions, setVersions] = useState(() => [
    { id: null, name: 'Main', items: withBase(recipe?.items || []), steps: keyed(recipe?.steps || ['']) },
    ...(recipe?.variants || []).map((v) => ({ ...v, items: withBase(v.items), steps: keyed(v.steps) })),
  ])
  const [at, setAt] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const save = useSaveRecipe()
  const v = versions[at]
  const set = (k) => (value) => setF((x) => ({ ...x, [k]: value }))
  const setV = (patch) => setVersions((list) => list.map((x, n) => (n === at ? { ...x, ...patch, touched: { ...x.touched, ...Object.fromEntries(Object.keys(patch).map((k) => [k, true])) } } : x)))
  const setSteps = (steps) => setV({ steps })
  const plain = (steps) => steps.map((s) => s.text.trim()).filter(Boolean)
  const ok = f.name.trim() && f.slots.length && versions.every((x) => x.items.length && x.items.every((i) => i.qty > 0))
  const shared = recipe?.shares_with && library.recipes.find((r) => r.id === recipe.shares_with)

  const submit = () => save.mutate({
    ...(recipe ? { id: recipe.id } : {}), ...f, items: toStored(versions[0].items), steps: plain(versions[0].steps),
    // Versions that simply follow the main recipe keep following it.
    variants: versions.slice(1).map((x) => ({
      id: x.id, name: x.name,
      ...(x.own_items || x.touched?.items ? { items: toStored(x.items) } : {}), ...(x.own_steps || x.touched?.steps ? { steps: plain(x.steps) } : {}),
    })),
  }, { onSuccess: onClose })

  return (
    <Sheet
      title={recipe ? 'Edit recipe' : 'New recipe'} onClose={onClose}
      footer={(
        <div>
          <Problem error={save.error} />
          {confirming ? (
            <div className="flex items-center gap-2"><p className="flex-1 text-sm text-zinc-700">Remove this recipe? Days already using it keep it.</p><Button className="h-11" onClick={() => setConfirming(false)}>Keep</Button><Button variant="danger" className="h-11" onClick={() => save.mutate({ id: recipe.id, archived: true }, { onSuccess: onClose })}>Remove</Button></div>
          ) : (
            <div className="flex gap-2">
              {recipe && <Button variant="ghost" className="h-11 px-3 text-red-600" onClick={() => setConfirming(true)}>Remove</Button>}
              <Button variant="primary" className="h-11 flex-1" disabled={!ok || save.isPending} onClick={submit}>{save.isPending ? 'Saving…' : 'Save recipe'}</Button>
            </div>
          )}
        </div>
      )}
    >
      <div className="space-y-4">
        <div><FieldLabel htmlFor="r-name">Name</FieldLabel><input id="r-name" className={inputClass} value={f.name} onChange={(e) => set('name')(e.target.value)} placeholder="Egg fried rice" /></div>
        <div><p className="mb-1 text-[13px] font-medium text-zinc-600">Good for</p><div className="flex flex-wrap gap-1.5">{TYPES.map(([k, label]) => <Chip key={k} active={f.slots.includes(k)} onClick={() => set('slots')(f.slots.includes(k) ? f.slots.filter((s) => s !== k) : [...f.slots, k])}>{label}</Chip>)}</div></div>
        <div className="grid grid-cols-2 gap-3">
          <div><FieldLabel htmlFor="r-prep">Prep</FieldLabel><NumberField id="r-prep" label="Prep minutes" className="w-full" unit="min" value={f.prep_min} onChange={set('prep_min')} /></div>
          <div><FieldLabel htmlFor="r-cook">Cooking</FieldLabel><NumberField id="r-cook" label="Cooking minutes" className="w-full" unit="min" value={f.cook_min} onChange={set('cook_min')} /></div>
          <div className="col-span-2"><FieldLabel htmlFor="r-time">Time note</FieldLabel><input id="r-time" className={inputClass} value={f.time_note} onChange={(e) => set('time_note')(e.target.value)} placeholder="With the rice already cooked" /></div>
        </div>

        <div className="border-t border-zinc-100 pt-4">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {(versions.length > 1 || at > 0) && versions.map((x, n) => <Chip key={x.id || n} active={at === n} onClick={() => setAt(n)}>{x.name}</Chip>)}
            <Chip onClick={() => { setVersions((list) => [...list, { id: newKey(), name: 'New version', items: list[0].items, steps: list[0].steps, own_items: true }]); setAt(versions.length) }}><Plus className="h-4 w-4" /> Version</Chip>
          </div>
          {at > 0 && (
            <div className="mb-3 flex gap-2">
              <input aria-label="Version name" className={inputClass} value={v.name} onChange={(e) => setV({ name: e.target.value })} />
              <Button variant="ghost" className="h-11 shrink-0 text-red-600" onClick={() => { setVersions((list) => list.filter((_, n) => n !== at)); setAt(0) }}>Delete version</Button>
            </div>
          )}
          <h3 className="text-sm font-semibold text-zinc-900">Ingredients for one serving</h3>
          {shared && at === 0 && <p className="mt-0.5 text-[13px] text-amber-700">Shared with {shared.name}. Changing them here changes both.</p>}
          <div className="mt-2"><ItemsEditor key={at} items={v.items} onChange={(items) => setV({ items })} foods={library.foods} hideTotals /></div>
          <p className="mt-2 text-sm text-zinc-600">One serving: <Totals totals={sumItems(v.items.filter((i) => i.qty != null))} className="font-semibold text-zinc-900" /></p>
        </div>

        <div className="border-t border-zinc-100 pt-4">
          <h3 className="mb-2 text-sm font-semibold text-zinc-900">Cooking steps</h3>
          <ol className="space-y-2">
            {v.steps.map((s, n) => (
              <li key={s.key} className="flex items-start gap-1.5">
                <span className="w-5 pt-3 text-right text-sm font-semibold tabular-nums text-zinc-500">{n + 1}</span>
                <textarea aria-label={`Step ${n + 1}`} rows={2} className={cn(inputClass, 'h-auto min-h-11 resize-y py-2')} value={s.text} onChange={(e) => setSteps(v.steps.map((x) => (x.key === s.key ? { ...x, text: e.target.value } : x)))} />
                <div className="flex shrink-0 flex-col">
                  <IconButton label={`Move step ${n + 1} up`} disabled={!n} className="disabled:opacity-30" onClick={() => setSteps(v.steps.map((x, k) => (k === n - 1 ? s : k === n ? v.steps[n - 1] : x)))}><ArrowUp className="h-4 w-4" /></IconButton>
                  <IconButton label={`Delete step ${n + 1}`} onClick={() => setSteps(v.steps.filter((x) => x.key !== s.key))}><X className="h-4 w-4" /></IconButton>
                </div>
              </li>
            ))}
          </ol>
          <Chip className="mt-2" onClick={() => setSteps([...v.steps, { key: newKey(), text: '' }])}><Plus className="h-4 w-4" /> Add step</Chip>
        </div>
        <div><FieldLabel htmlFor="r-notes">Notes</FieldLabel><textarea id="r-notes" className={cn(inputClass, 'h-20 py-2')} value={f.notes} onChange={(e) => set('notes')(e.target.value)} /></div>
      </div>
    </Sheet>
  )
}

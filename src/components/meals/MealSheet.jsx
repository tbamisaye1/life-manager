import { useState } from 'react'
import { MoreHorizontal, Star } from 'lucide-react'
import { Button, DropdownMenu, IconButton, Loading, Segmented, Sheet } from '../ui'
import { cn } from '../../lib/cn'
import { SLOTS, atLeast, gramText, itemsValid, kcalText, mealOptions, needsOilAnswer, newKey, qtyText, sameItems, slotMeta, sumItems, toStored, withBase } from '../../lib/meals'
import { useEditLog, useLogMeal, usePlanSlot, useResetSlot, useSaveRecipe } from '../../hooks/useMeals'
import { Problem } from './bits'
import { CookTab } from './CookTab'
import { CopyMealSheet } from './CopyMealSheet'
import { ItemsEditor } from './ItemsEditor'
import { useTicks } from './useTicks'

const Big = ({ value, label }) => (
  <div><p className="text-xl font-bold tabular-nums tracking-tight text-zinc-900">{value}</p><p className="text-[13px] text-zinc-500">{label}</p></div>
)

/**
 * One meal, opened from a planned slot, a logged entry, a swap choice or the
 * recipe list. `target`: { date, slot?, slotData?, log?, option?, substitute? }.
 * Edits stay in this draft until you press a button, so a failed save loses nothing.
 */
export function MealSheet({ target, library, onClose, onEditRecipe }) {
  const { date, slotData, log, option, substitute } = target
  const [slot, setSlot] = useState(target.slot || null)
  const recipeId = option?.id || log?.recipe_id || slotData?.recipe_id
  const variantId = option ? option.variant_id : slotData?.variant_id
  const saved = mealOptions(library?.recipes || []).find((o) => o.id === recipeId && o.variant_id === (variantId || null))
  const recipe = library?.recipes.find((r) => r.id === recipeId)
  const partial = slotData?.status === 'partial' && !log

  const [start] = useState(() => withBase(log ? log.items : option ? option.items : partial ? slotData.remaining : slotData.items))
  const [items, setItems] = useState(start)
  const [tab, setTab] = useState(target.tab || 'amounts')
  const [asking, setAsking] = useState(false) // keep the rest, or close the meal?
  const [anySlot, setAnySlot] = useState(false)
  const [copying, setCopying] = useState(false)
  const [note, setNote] = useState('')
  const [requestId] = useState(newKey) // same id on retry, so a retry can't log twice
  const ticks = useTicks(`${date}.${target.slot || 'any'}.${recipeId || 'one-off'}`)

  const plan = usePlanSlot()
  const logMeal = useLogMeal()
  const editLog = useEditLog()
  const reset = useResetSlot()
  const saveRecipe = useSaveRecipe()
  const busy = plan.isPending || logMeal.isPending || editLog.isPending || reset.isPending || saveRecipe.isPending
  const error = plan.error || logMeal.error || editLog.error || reset.error || saveRecipe.error

  if (!library) return <Sheet title="Meal" onClose={onClose}><Loading /></Sheet>

  const totals = sumItems(items.filter((i) => i.qty != null))
  const changed = !sameItems(items, start)
  const valid = itemsValid(items) && !needsOilAnswer(items)
  const steps = saved?.steps || []
  const title = option?.title || log?.name || slotData?.name
  const left = log ? [] : items.flatMap((i) => {
    const was = start.find((s) => s.key === i.key)
    return was && i.qty < was.qty ? [{ ...was, qty: was.qty - i.qty }] : []
  })

  const planBody = () => (option
    ? { date, slot, recipe_id: option.id, variant_id: option.variant_id, ...(changed ? { items: toStored(items) } : {}) }
    : { date, slot, items: toStored(items) })
  const savePlan = () => plan.mutate(planBody(), { onSuccess: onClose })

  const eat = async (close) => {
    try {
      // Eating something from the swap list also makes it this slot's plan.
      if (option) await plan.mutateAsync({ date, slot, recipe_id: option.id, variant_id: option.variant_id })
      const keys = new Set(items.map((i) => i.key))
      await logMeal.mutateAsync({
        request_id: requestId, date, slot, close, items: toStored(items.filter((i) => i.qty > 0)), drop: start.filter((i) => !keys.has(i.key)).map((i) => i.key),
      })
      onClose()
    } catch { /* shown above the buttons; the draft stays */ }
  }
  const updateRecipe = () => saveRecipe.mutate({ id: recipeId, ...(variantId ? { variant_id: variantId } : {}), items: toStored(items) }, {
    onSuccess: () => setNote(recipe?.shares_with ? 'Saved recipe updated. Its twin dish shares these ingredients, so it changed too.' : 'Saved recipe updated. Meals you already logged keep their numbers.'),
  })
  const usual = () => setItems(withBase(saved?.items || start))

  const menu = [
    saved && { key: 'usual', label: 'Reset to the saved recipe', onSelect: usual },
    slotData?.changed && !slotData.logs.length && { key: 'week', label: 'Back to my weekly plan', onSelect: () => reset.mutate({ date, slot }, { onSuccess: onClose }) },
    recipe && { key: 'update', label: 'Update saved recipe with these amounts', disabled: !valid, onSelect: updateRecipe },
    recipe && onEditRecipe && { key: 'edit', label: 'Edit name, steps and times', onSelect: () => onEditRecipe(recipe) },
    slotData && !log && { key: 'copy', label: 'Copy to another day', onSelect: () => setCopying(true) },
  ].filter(Boolean)

  const primary = 'h-11 flex-1'
  const footer = (
    <div>
      <Problem error={error} />
      {note && <p role="status" className="mb-2 text-[13px] text-emerald-700">{note}</p>}
      {asking ? (
        <div>
          <p className="text-sm font-medium text-zinc-900">You left {left.map((i) => `${qtyText(i)} ${i.name.toLowerCase()}`).join(', ')}.</p>
          <div className="mt-2 flex gap-2">
            <Button className={primary} disabled={busy} onClick={() => eat(false)}>Keep it for later</Button>
            <Button className={primary} variant="primary" disabled={busy} onClick={() => eat(true)}>{busy ? 'Saving…' : 'Close the meal'}</Button>
          </div>
        </div>
      ) : (
        <>
          <p className="mb-2 flex items-baseline justify-between gap-2 text-sm">
            <span className="text-zinc-500">{valid ? 'This plate' : needsOilAnswer(items) ? 'Oil question above' : 'Check the amounts'}</span>
            <span className="whitespace-nowrap font-semibold tabular-nums text-zinc-900">{atLeast(totals, 'kcal')}{kcalText(totals.kcal)} · {atLeast(totals, 'protein')}{totals.protein == null ? 'protein unknown' : `${gramText(totals.protein)} protein`}</span>
          </p>
          <div className="flex gap-2">
            {log && <Button className={primary} variant="primary" disabled={busy || !valid || !changed} onClick={() => editLog.mutate({ id: log.id, items: toStored(items.filter((i) => i.qty > 0)) }, { onSuccess: onClose })}>{busy ? 'Saving…' : 'Save what I ate'}</Button>}
            {!log && slot && (
              <>
                {!partial && <Button className={primary} disabled={busy || !valid || (!option && !changed)} onClick={savePlan}>{option ? `Plan for ${slotMeta(slot).type}` : 'Save this serving'}</Button>}
                <Button className={primary} variant="primary" disabled={busy || !valid} onClick={() => (left.length ? setAsking(true) : eat(true))}>{busy ? 'Saving…' : 'Log what I ate'}</Button>
              </>
            )}
            {!log && !slot && (
              <div className="w-full">
                <p className="mb-1.5 text-[13px] text-zinc-500">Use today for</p>
                <div className="flex flex-wrap gap-2">
                  {SLOTS.filter((x) => anySlot || option.slots.includes(x.type)).map((x) => <Button key={x.key} variant={anySlot ? 'secondary' : 'primary'} className="h-11 flex-1 whitespace-nowrap px-3" onClick={() => setSlot(x.key)}>{x.label}</Button>)}
                  {!anySlot && <Button className="h-11 px-3" onClick={() => setAnySlot(true)}>Other</Button>}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )

  return (
    <Sheet
      title={title}
      subtitle={[slot && slotMeta(slot)?.label, log ? 'What you ate' : partial ? 'What you saved for later' : null].filter(Boolean).join(' · ') || undefined}
      onClose={onClose}
      footer={footer}
      actions={(
        <>
          {recipe && <IconButton className="h-10 w-10" label={recipe.favourite ? 'Remove from favourites' : 'Add to favourites'} onClick={() => saveRecipe.mutate({ id: recipe.id, favourite: !recipe.favourite })}><Star className={cn('h-5 w-5', recipe.favourite && 'fill-amber-400 text-amber-400')} /></IconButton>}
          {menu.length > 0 && <DropdownMenu items={menu} trigger={<IconButton label="More" className="h-10 w-10"><MoreHorizontal className="h-5 w-5" /></IconButton>} />}
        </>
      )}
    >
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <Big value={kcalText(totals.kcal)} label={log ? 'eaten' : 'this serving'} />
        <Big value={totals.protein == null ? 'Unknown' : gramText(totals.protein)} label="protein" />
        {saved && <p className="ml-auto text-right text-[13px] leading-snug text-zinc-500">{saved.prep_min || 0} min prep<br />{saved.cook_min ? `${saved.cook_min} min cooking` : 'no cooking'}<br />1 serving</p>}
      </div>
      {saved?.time_note && <p className="-mt-2 mb-4 text-[13px] text-zinc-500">{saved.time_note}.</p>}
      {recipe?.notes && <p className="mb-4 whitespace-pre-wrap rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600">{recipe.notes}</p>}
      <div className="mb-3"><Segmented label="Meal view" value={tab} onChange={setTab} options={[{ key: 'amounts', label: 'What to weigh' }, { key: 'cook', label: 'Cook' }]} /></div>
      {tab === 'amounts'
        ? <ItemsEditor items={items} onChange={(next) => { setItems(next); setAsking(false); setNote('') }} foods={library.foods} startReplacing={substitute} hideTotals />
        : <CookTab items={items} steps={steps} ticks={ticks} />}
      {copying && <CopyMealSheet date={date} slot={slot} name={title} onClose={() => setCopying(false)} />}
    </Sheet>
  )
}

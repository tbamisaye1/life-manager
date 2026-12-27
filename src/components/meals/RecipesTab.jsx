import { useState } from 'react'
import { ChevronRight, Clock, Plus, Star } from 'lucide-react'
import { Badge, Button, Card, ErrorState, Loading, Segmented } from '../ui'
import { dayKey, foodLine, gramText, kcalText, mealOptions, portionSummary } from '../../lib/meals'
import { Chip, inputClass } from './bits'
import { FoodEditor } from './FoodEditor'

const GROUPS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch and dinner'], ['dinner', 'Dinner'], ['snack', 'Snacks']]

function RecipeCard({ options, open }) {
  const [main, ...versions] = options
  const show = (option) => open({ kind: 'meal', target: { date: dayKey(), option } })
  return (
    <Card className="flex flex-col">
      <button type="button" onClick={() => show(main)} className="flex-1 rounded-xl p-4 text-left hover:bg-zinc-50 focus-ring">
        <span className="flex items-start justify-between gap-2">
          <span className="text-[15px] font-semibold leading-snug text-zinc-900">{main.name}</span>
          {main.favourite ? <Star aria-label="Favourite" className="mt-0.5 h-4 w-4 shrink-0 fill-amber-400 text-amber-400" /> : null}
        </span>
        <span className="mt-1 block text-[13px] leading-snug text-zinc-500">{portionSummary(main.items)}</span>
        <span className="mt-2 flex flex-wrap items-center gap-x-3 text-sm tabular-nums"><span className="font-semibold text-zinc-800">{kcalText(main.totals.kcal)} · {main.totals.protein == null ? 'protein unknown' : `${gramText(main.totals.protein)} protein`}</span><span className="inline-flex items-center gap-1 text-[13px] text-zinc-500"><Clock className="h-3.5 w-3.5" /> {main.minutes} min</span></span>
      </button>
      {versions.length > 0 && <div className="flex flex-wrap gap-1.5 px-4 pb-3">{versions.map((v) => <Chip key={v.uid} onClick={() => show(v)}>{v.title.split(': ').at(-1)}</Chip>)}</div>}
    </Card>
  )
}

export function RecipesTab({ library, isError, refetch, open }) {
  const [view, setView] = useState('recipes')
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState(null) // { food } | { pot: true } | {}
  if (isError) return <ErrorState message="Couldn't load your recipes" onRetry={refetch} />
  if (!library) return <Loading label="Loading your recipes…" />

  const match = (text) => q.toLowerCase().split(/\s+/).every((w) => text.toLowerCase().includes(w))
  const options = mealOptions(library.recipes)
  const byRecipe = library.recipes.filter((r) => match(`${r.name} ${r.items.map((i) => i.name).join(' ')}`)).map((r) => options.filter((o) => o.id === r.id))
  const group = (r) => (r.slots.includes('breakfast') ? 'breakfast' : r.slots.includes('snack') ? 'snack' : r.slots[0])
  const foods = library.foods.filter((f) => Boolean(f.pot) === (view === 'pots') && match(`${f.name} ${f.state}`))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Library" value={view} onChange={setView} options={[{ key: 'recipes', label: 'Recipes' }, { key: 'foods', label: 'Foods' }, { key: 'pots', label: 'Family pots' }]} />
        <input aria-label="Search" className={`${inputClass} order-last sm:order-none sm:w-64`} placeholder={view === 'recipes' ? 'Search name or ingredient' : 'Search'} value={q} onChange={(e) => setQ(e.target.value)} />
        <Button variant="primary" className="ml-auto h-10 px-3" onClick={() => (view === 'recipes' ? open({ kind: 'recipe' }) : setEditing({ pot: view === 'pots' }))}><Plus className="h-4 w-4" /> {view === 'recipes' ? 'Recipe' : view === 'pots' ? 'Pot' : 'Food'}</Button>
      </div>

      {view === 'recipes' ? GROUPS.map(([key, label]) => {
        const list = byRecipe.filter(([r]) => group(r) === key)
        return list.length > 0 && (
          <section key={key}>
            <h2 className="mb-2 px-1 text-sm font-semibold text-zinc-700">{label === 'Lunch and dinner' ? 'Lunch' : label}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((o) => <RecipeCard key={o[0].id} options={o} open={open} />)}</div>
          </section>
        )
      }) : (
        <>
          <p className="px-1 text-[13px] text-zinc-500">{view === 'pots' ? 'Starting pots are rough estimates. Open one and enter what you really cooked.' : 'Tap a food to use the numbers on your own pack.'}</p>
          <Card className="divide-y divide-zinc-100 overflow-hidden">
            {foods.map((f) => (
              <button key={f.id} type="button" onClick={() => setEditing({ food: f })} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 focus-ring">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-medium text-zinc-900">{f.name}{f.state && !f.pot && <span className="font-normal text-zinc-500">, {f.state}</span>}</span>
                  <span className="block text-[13px] tabular-nums text-zinc-500">{foodLine(f)}</span>
                </span>
                <Badge tone={f.source === 'label' ? 'green' : 'neutral'}>{f.source === 'label' ? 'Your label' : 'Estimate'}</Badge>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
              </button>
            ))}
          </Card>
        </>
      )}
      {((view === 'recipes' && !byRecipe.length) || (view !== 'recipes' && !foods.length)) && <p className="py-8 text-center text-sm text-zinc-500">{q ? `Nothing matches “${q}”.` : 'Nothing here yet.'}</p>}
      {editing && <FoodEditor food={editing.food} pot={editing.pot} library={library} onClose={() => setEditing(null)} />}
    </div>
  )
}

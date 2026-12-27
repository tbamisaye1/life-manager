import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Segmented } from '../components/ui'
import { MealSheet } from '../components/meals/MealSheet'
import { MealSettingsSheet } from '../components/meals/MealSettingsSheet'
import { QuickAddSheet } from '../components/meals/QuickAddSheet'
import { RecipeEditor } from '../components/meals/RecipeEditor'
import { RecipesTab } from '../components/meals/RecipesTab'
import { SwapSheet } from '../components/meals/SwapSheet'
import { TodayTab } from '../components/meals/TodayTab'
import { TrendsSheet } from '../components/meals/TrendsSheet'
import { WeekTab } from '../components/meals/WeekTab'
import { dayKey } from '../lib/meals'
import { useMealLibrary } from '../hooks/useMeals'

const TABS = [{ key: 'today', label: 'Today' }, { key: 'week', label: 'Week' }, { key: 'recipes', label: 'Recipes' }]

export default function MealsPage() {
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'today'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : dayKey()
  const go = (next) => setParams((p) => {
    const q = new URLSearchParams(p)
    for (const [k, v] of Object.entries(next)) if (v) q.set(k, v); else q.delete(k)
    return q
  }, { replace: true })
  const setDate = (d) => go({ date: d === dayKey() ? null : d })
  const { data: library, isError, refetch } = useMealLibrary()
  const [sheet, open] = useState(null)
  const close = () => open(null)

  return (
    <div>
      <div className="mb-4 flex justify-center"><Segmented label="Meals view" options={TABS} value={tab} onChange={(t) => go({ tab: t === 'today' ? null : t })} /></div>

      {tab === 'today' && <TodayTab date={date} setDate={setDate} open={open} />}
      {tab === 'week' && <WeekTab date={date} setDate={setDate} open={(s) => (s.kind === 'goto' ? go({ tab: null, date: s.date === dayKey() ? null : s.date }) : open(s))} />}
      {tab === 'recipes' && <RecipesTab library={library} isError={isError} refetch={refetch} open={open} />}

      {sheet?.kind === 'swap' && (
        <SwapSheet
          day={sheet.day} slot={sheet.slot} library={library} onClose={close}
          onPortions={(option, extra = {}) => open({ kind: 'meal', target: { date: sheet.day.date, slot: sheet.slot.slot, option, ...extra } })}
        />
      )}
      {sheet?.kind === 'meal' && library && (
        <MealSheet
          key={`${sheet.target.option?.uid || ''}${sheet.target.slot || ''}${sheet.target.log?.id || ''}`}
          target={sheet.target} library={library} onClose={close} onEditRecipe={(recipe) => open({ kind: 'recipe', recipe })}
        />
      )}
      {sheet?.kind === 'add' && <QuickAddSheet date={date} library={library} recentIds={sheet.recentIds} onClose={close} />}
      {sheet?.kind === 'recipe' && library && <RecipeEditor recipe={sheet.recipe} library={library} onClose={close} />}
      {sheet?.kind === 'settings' && library && <MealSettingsSheet settings={library.settings} onClose={close} />}
      {sheet?.kind === 'trends' && <TrendsSheet date={date} onClose={close} />}
    </div>
  )
}

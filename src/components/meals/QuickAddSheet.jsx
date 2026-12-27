import { useState } from 'react'
import { Button, Loading, Segmented, Sheet } from '../ui'
import { itemFromFood, itemsValid, needsOilAnswer, newKey, sumItems, toStored } from '../../lib/meals'
import { useLogMeal } from '../../hooks/useMeals'
import { Problem, Totals } from './bits'
import { FoodList, ManualItem } from './FoodPicker'
import { ItemsEditor } from './ItemsEditor'

/** Something you ate that wasn't planned: a saved food, or typed in by hand. */
export function QuickAddSheet({ date, library, recentIds, onClose }) {
  const [items, setItems] = useState([])
  const [mode, setMode] = useState('foods')
  const [requestId] = useState(newKey)
  const log = useLogMeal()
  const add = (item) => setItems((list) => [...list, item])
  const save = (list) => log.mutate({ request_id: requestId, date, slot: 'extra', name: list.map((i) => i.name).join(', '), items: toStored(list) }, { onSuccess: onClose })

  if (!library) return <Sheet title="Add food" onClose={onClose}><Loading /></Sheet>
  const recent = recentIds.map((id) => library.foods.find((f) => f.id === id)).filter(Boolean).slice(0, 5)

  return (
    <Sheet
      title="Add food you ate" subtitle="On top of your plan" onClose={onClose}
      footer={items.length > 0 && (
        <div>
          <Problem error={log.error} />
          <div className="flex items-center justify-between gap-3">
            <Totals totals={sumItems(items.filter((i) => i.qty != null))} className="text-sm font-semibold text-zinc-900" />
            <Button variant="primary" className="h-11 shrink-0" disabled={!itemsValid(items) || needsOilAnswer(items) || log.isPending} onClick={() => save(items)}>{log.isPending ? 'Saving…' : 'Log it'}</Button>
          </div>
        </div>
      )}
    >
      {items.length > 0 ? <ItemsEditor items={items} onChange={setItems} foods={library.foods} scale={false} hideTotals /> : (
        <>
          <div className="mb-3"><Segmented label="How to add" value={mode} onChange={setMode} options={[{ key: 'foods', label: 'My foods' }, { key: 'manual', label: 'Type it in' }]} /></div>
          {mode === 'foods' ? <FoodList foods={library.foods} recent={recent} onPick={(f) => add(itemFromFood(f))} /> : <ManualItem onAdd={add} addLabel="Next" />}
        </>
      )}
    </Sheet>
  )
}

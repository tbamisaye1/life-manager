import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { Button, Checkbox, IconButton, Loading, Sheet } from '../ui'
import { qtyText, unitText } from '../../lib/meals'
import { useMealLibrary, useMealShopping, useSaveFood, useSyncShopping } from '../../hooks/useMeals'
import { NumberField, Problem } from './bits'
import { FoodEditor } from './FoodEditor'
import { syncNote } from './groceryText'

function GroceryRow({ row, onStock, onAssumptions }) {
  const [have, setHave] = useState(row.on_hand)
  const [seen, setSeen] = useState(row.on_hand)
  if (seen !== row.on_hand) { setSeen(row.on_hand); setHave(row.on_hand) }
  const all = row.to_buy === 0
  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <Checkbox checked={all} onChange={(on) => onStock(row, on ? row.needed : null)} className="mt-1 h-6 w-6" label={`I have all the ${row.name.toLowerCase()} I need`} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium text-zinc-900">{row.name}{row.state && <span className="font-normal text-zinc-500">, {row.state}</span>}</p>
          <p className="text-[13px] tabular-nums text-zinc-500">Needed {qtyText({ ...row, qty: row.needed })}</p>
          <p className={all ? 'text-[13px] font-medium text-emerald-700' : 'text-[13px] font-medium text-zinc-800'}>
            {all ? (row.bought > 0 ? 'Bought' : 'Already have it') : `To buy: ${row.parts.filter((p) => p.to_buy > 0).map((p) => (row.parts.length > 1 ? `${p.name.toLowerCase()} ${p.label}` : p.label)).join(', ')}`}
          </p>
        </div>
        <div className="shrink-0">
          <p className="mb-1 text-right text-xs text-zinc-500">Already have</p>
          <span
            onBlur={() => { if (have !== row.on_hand) onStock(row, have) }}
            onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur() }}
          >
            <NumberField label={`${row.name} you already have`} value={have} onChange={setHave} placeholder="0" unit={unitText(row, 2)} className="w-28" />
          </span>
        </div>
        <IconButton label={`Buying assumptions for ${row.name}`} className="mt-5 h-11 w-8" onClick={() => onAssumptions(row)}><Settings2 className="h-4 w-4" /></IconButton>
      </div>
    </li>
  )
}

/** Needed, already have, to buy: checked before anything reaches Shopping. */
export function GrocerySheet({ week, from, onClose }) {
  const { data } = useMealShopping(week, from)
  const { data: library } = useMealLibrary()
  const save = useSaveFood()
  const sync = useSyncShopping()
  const [editing, setEditing] = useState(null)
  const missing = data?.rows.flatMap((r) => r.parts).filter((p) => p.to_buy > 0).length || 0

  return (
    <Sheet
      title="Check what you have" subtitle="Weights you eat are cooked. What to buy is an estimate you can adjust." onClose={onClose}
      footer={(
        <div>
          <Problem error={save.error || sync.error} />
          {sync.data && !sync.error && <p role="status" className="mb-2 text-[13px] text-emerald-700">{syncNote(sync.data)}</p>}
          <Button variant="primary" className="h-11 w-full" disabled={!data || sync.isPending || save.isPending || (!missing && !data.synced)} onClick={() => sync.mutate({ week, from })}>
            {sync.isPending ? 'Adding…' : missing ? `Put ${missing} ${missing === 1 ? 'item' : 'items'} on my Shopping list` : 'Update my Shopping list'}
          </Button>
        </div>
      )}
    >
      {!data ? <Loading /> : (
        <>
          <ul className="-my-3 divide-y divide-zinc-100">{data.rows.map((r) => <GroceryRow key={r.food_id} row={r} onStock={(row, qty) => save.mutate({ id: row.food_id, on_hand: qty })} onAssumptions={(row) => setEditing(row.food_id)} />)}</ul>
          {!data.rows.length && <p className="py-6 text-center text-sm text-zinc-500">Nothing left to eat this week, so nothing to buy.</p>}
          {data.one_off.length > 0 && <p className="mt-6 text-[13px] text-zinc-500">Not saved as foods, so check these yourself: {data.one_off.join(', ')}.</p>}
          <p className="mt-6 text-[13px] text-zinc-500">Check your cupboard for salt, pepper, garlic, chilli, paprika, suya spice and lemon.</p>
        </>
      )}
      {editing && library && <FoodEditor food={library.foods.find((f) => f.id === editing)} library={library} onClose={() => setEditing(null)} />}
    </Sheet>
  )
}

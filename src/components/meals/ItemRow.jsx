import { useState } from 'react'
import { ArrowLeftRight, Bone, ChevronDown, Scale, Trash2 } from 'lucide-react'
import { cn } from '../../lib/cn'
import { cleanNumber, gramText, kcalText, nutrientOf, stepsFor, unitText } from '../../lib/meals'
import { Chip, NumberField } from './bits'

/** Cooked wings on the plate, minus what's left at the end. */
function BoneCalculator({ onUse }) {
  const [served, setServed] = useState(null)
  const [scraps, setScraps] = useState(null)
  const edible = served != null && scraps != null ? served - scraps : null
  return (
    <div className="rounded-lg bg-white p-3">
      <p className="mb-2 text-[13px] font-medium text-zinc-700">Weigh with bones</p>
      <div className="grid grid-cols-2 gap-2">
        <div><p className="mb-1 text-xs text-zinc-500">Cooked, as served</p><NumberField label="Cooked weight served" value={served} onChange={setServed} unit="g" className="w-full" /></div>
        <div><p className="mb-1 text-xs text-zinc-500">Bones and scraps</p><NumberField label="Bones and scraps" value={scraps} onChange={setScraps} unit="g" className="w-full" /></div>
      </div>
      <Chip className="mt-2 w-full" disabled={!(edible > 0)} onClick={() => onUse(edible)}>
        {edible > 0 ? `Use ${cleanNumber(edible)} g eaten` : edible != null ? 'Scraps weigh more than the plate' : 'Enter both weights'}
      </Chip>
    </div>
  )
}

/** One ingredient: editable amount, with its kcal and protein. Tap for quick changes. */
export function ItemRow({ item, open, onToggle, onChange, onRemove, onReplace, onMeasure }) {
  const [bones, setBones] = useState(false)
  const set = (qty) => onChange({ ...item, qty: Math.max(0, Number(qty.toFixed(3))) })
  const steps = stepsFor(item, item.base)
  const short = item.on_hand != null && item.on_hand < item.qty

  return (
    <div className={cn('rounded-xl border', open ? 'border-zinc-200 bg-zinc-50' : 'border-transparent')}>
      <div className="flex items-center gap-2 px-2 py-2">
        <button type="button" onClick={onToggle} aria-expanded={open} aria-label={`${item.name}: more options`} className="flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded text-left focus-ring">
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-zinc-400 transition-transform', open && 'rotate-180')} />
          <span className="min-w-0">
            <span className="block text-sm font-medium leading-snug text-zinc-900">{item.name}{item.state && <span className="font-normal text-zinc-500">, {item.state}</span>}</span>
            <span className="block text-[13px] tabular-nums text-zinc-500">
              {kcalText(nutrientOf(item, 'kcal'))} · {nutrientOf(item, 'protein') == null ? 'protein unknown' : `${gramText(nutrientOf(item, 'protein'))} protein`}
            </span>
            {short && <span className="block text-[13px] font-medium text-amber-700">{item.on_hand > 0 ? `Only ${cleanNumber(item.on_hand)} ${unitText(item, item.on_hand)} in` : 'None in'}</span>}
          </span>
        </button>
        <NumberField label={`${item.name} amount in ${unitText(item) || 'items'}`} value={item.qty} invalid={item.qty == null} onChange={(qty) => onChange({ ...item, qty })} unit={unitText(item)} className="w-[7.25rem]" />
      </div>

      {open && (
        <div className="space-y-2 px-2 pb-3">
          <div className="grid grid-cols-4 gap-1.5">
            {[-steps[1], -steps[0], steps[0], steps[1]].map((n) => (
              <Chip key={n} className="px-1" disabled={(item.qty || 0) + n < 0} onClick={() => set((item.qty || 0) + n)}>{n > 0 ? '+' : '−'}{Math.abs(n)}{item.unit === 'each' ? '' : ` ${item.unit}`}</Chip>
            ))}
            {[[0.5, 'Half'], [1, 'Normal'], [1.5, '1.5×'], [2, 'Double']].map(([m, label]) => (
              <Chip key={m} className="px-1" active={item.base > 0 && item.qty === item.base * m} disabled={!(item.base > 0)} onClick={() => set(item.base * m)}>{label}</Chip>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(item.measures || []).map((m) => <Chip key={m.name} onClick={() => set(m.qty)}>{m.name} ({cleanNumber(m.qty)} {item.unit})</Chip>)}
            {Boolean(item.is_oil) && <Chip onClick={() => set(0)}>No oil</Chip>}
            {Boolean(item.bone_in) && <Chip active={bones} onClick={() => setBones(!bones)}><Bone className="h-4 w-4" /> With bones</Chip>}
            {item.food_id && item.unit !== 'each' && onMeasure && <Chip onClick={() => onMeasure(item)}><Scale className="h-4 w-4" /> Save a scoop</Chip>}
            {onReplace && <Chip onClick={() => onReplace(item)}><ArrowLeftRight className="h-4 w-4" /> Substitute</Chip>}
            <Chip onClick={() => onRemove(item)}><Trash2 className="h-4 w-4" /> Remove</Chip>
          </div>
          {bones && <BoneCalculator onUse={(qty) => { set(qty); setBones(false) }} />}
        </div>
      )}
    </div>
  )
}

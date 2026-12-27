import { Apple, Check, CircleDashed, Clock3, Coffee, Moon, SkipForward, Sun } from 'lucide-react'
import { Badge, Button } from '../ui'
import { cn } from '../../lib/cn'
import { gramText, kcalText, portionSummary, qtyText, sumItems } from '../../lib/meals'

const SLOT_ICONS = { breakfast: Coffee, lunch: Sun, dinner: Moon, snack: Apple }
const STATUS = {
  eaten: { tone: 'green', icon: Check, label: 'Eaten' },
  partial: { tone: 'amber', icon: Clock3, label: 'Some left' },
  skipped: { tone: 'neutral', icon: SkipForward, label: 'Skipped' },
  empty: { tone: 'neutral', icon: CircleDashed, label: 'Nothing planned' },
}
const link = 'inline-flex h-11 items-center rounded-lg px-2.5 text-sm font-medium text-accent-600 hover:bg-accent-50 focus-ring disabled:opacity-50'
const Numbers = ({ totals, className }) => <span className={cn('tabular-nums', className)}>{kcalText(totals.kcal)} · {totals.protein == null ? 'protein unknown' : `${gramText(totals.protein)} protein`}</span>

/** One thing you logged, with its own Edit and Undo. */
export function LoggedLine({ log, showName, onEdit, onUndo, busy }) {
  return (
    <div className="flex items-center gap-1">
      <div className="min-w-0 flex-1">
        {showName && <p className="text-[15px] font-medium text-zinc-900">{log.name}</p>}
        <p className="text-[13px] leading-snug text-zinc-500">{portionSummary(log.items)}</p>
        <Numbers totals={sumItems(log.items)} className="text-[13px] font-medium text-zinc-700" />
      </div>
      <button type="button" className={link} onClick={() => onEdit(log)} aria-label={`Edit ${log.name}`}>Edit</button>
      <button type="button" className={link} disabled={busy} onClick={() => onUndo(log)} aria-label={`Undo ${log.name}`}>Undo</button>
    </div>
  )
}

/** A meal slot. `featured` is the next meal, shown larger with every action. */
export function MealRow({ slot, featured, pinned, note, busy, onLog, onLogItem, onSwap, onOpen, onSkip, onEditLog, onUndo, onClose }) {
  const Icon = SLOT_ICONS[slot.type]
  const status = STATUS[slot.status]
  const pending = ['planned', 'partial'].includes(slot.status)
  const items = slot.status === 'partial' ? slot.remaining : slot.items
  const totals = slot.status === 'partial' ? slot.left : slot.planned

  return (
    <div className={cn('px-4 py-3', featured && 'py-4')}>
      <div className="flex items-center gap-2 text-[13px] text-zinc-500">
        <Icon className="h-4 w-4 text-zinc-400" />
        <span className="font-medium">{slot.label}</span>
        {status && <Badge tone={status.tone}><status.icon className="h-3 w-3" /> {status.label}</Badge>}
        {pinned && <Badge tone="accent">Up next, above</Badge>}
        {note && <span className="ml-auto text-right">{note}</span>}
      </div>

      {slot.status === 'eaten' ? (
        <div className="mt-0.5 space-y-1">
          <p className="text-[15px] font-medium text-zinc-900">{slot.name}</p>
          {slot.logs.map((l) => <LoggedLine key={l.id} log={l} onEdit={onEditLog} onUndo={onUndo} busy={busy} />)}
        </div>
      ) : (
        <>
          <button type="button" onClick={onOpen} disabled={slot.status === 'empty'} className="mt-0.5 block w-full rounded text-left focus-ring">
            <span className={cn('block font-semibold leading-snug text-zinc-900', featured ? 'text-lg' : 'text-[15px]', slot.status === 'skipped' && 'text-zinc-400')}>{slot.name}</span>
            {slot.status !== 'skipped' && <span className="mt-0.5 block text-[13px] leading-snug text-zinc-500">{slot.status === 'partial' && 'Still to eat: '}{portionSummary(items)}</span>}
            {pending && <Numbers totals={totals} className={cn('mt-0.5 block font-medium text-zinc-800', featured ? 'text-base' : 'text-sm')} />}
          </button>

          {slot.status === 'partial' && <div className="mt-2 rounded-lg bg-zinc-50 px-3 py-1">{slot.logs.map((l) => <LoggedLine key={l.id} log={l} onEdit={onEditLog} onUndo={onUndo} busy={busy} />)}</div>}

          {!pinned && (
            <div className={cn('mt-2 flex flex-wrap items-center gap-1.5', featured && 'mt-3 gap-2')}>
              {pending && <Button variant={featured ? 'primary' : 'secondary'} className={cn('h-11 whitespace-nowrap px-3', featured && 'h-12 w-full text-base')} disabled={busy} onClick={onLog}><Check className="h-4 w-4" /> {slot.status === 'partial' ? 'Log the rest' : 'Log as planned'}</Button>}
              {slot.status === 'planned' && <Button className={cn('h-11 px-3', featured && 'flex-1')} onClick={onSwap}>Swap</Button>}
              {pending && <Button variant={featured ? 'secondary' : 'ghost'} className={cn('h-11 px-2.5', featured && 'flex-1')} onClick={onOpen}>View / edit</Button>}
              {slot.status === 'planned' && <Button variant="ghost" className="h-11 px-2.5" disabled={busy} onClick={() => onSkip(true)}>Skip</Button>}
              {slot.status === 'partial' && <Button variant="ghost" className="h-11 px-2.5" disabled={busy} onClick={onClose}>I'm done</Button>}
              {slot.status === 'skipped' && <Button className="h-11" disabled={busy} onClick={() => onSkip(false)}>Bring back</Button>}
              {slot.status === 'empty' && <Button className="h-11" onClick={onSwap}>Choose a meal</Button>}
            </div>
          )}
          {!pinned && slot.type === 'snack' && pending && items.length > 1 && (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {items.map((i) => <Button key={i.key} variant="ghost" className="h-11 border border-dashed border-zinc-200 px-3 text-[13px]" disabled={busy} onClick={() => onLogItem(i)}>Just the {i.name.toLowerCase()}, {qtyText(i)}</Button>)}
            </div>
          )}
        </>
      )}
    </div>
  )
}

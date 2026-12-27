import { useState } from 'react'
import { Button, Sheet } from '../ui'
import { dayLabel, mondayOf, shiftDay } from '../../lib/meals'
import { useCopyWeek, useSaveTemplate } from '../../hooks/useMeals'
import { FieldLabel, Problem, inputClass } from './bits'

/** Copy a week elsewhere, or make it the week that repeats. */
export function WeekActionSheet({ action, start, onClose }) {
  const [to, setTo] = useState(shiftDay(start, 7))
  const copy = useCopyWeek()
  const template = useSaveTemplate()
  const isCopy = action === 'copy'
  const target = to && mondayOf(to)
  const busy = copy.isPending || template.isPending
  return (
    <Sheet
      title={isCopy ? 'Copy this week' : 'Make this my repeating week'} onClose={onClose}
      footer={copy.data ? <Button variant="primary" className="h-11 w-full" onClick={onClose}>Done</Button> : (
        <Button variant="primary" className="h-11 w-full" disabled={busy || (isCopy && (!target || target === start))} onClick={() => (isCopy ? copy.mutate({ from: start, to: target }) : template.mutate(start, { onSuccess: onClose }))}>
          {busy ? 'Saving…' : isCopy ? `Copy to the week of ${target ? dayLabel(target, 'd MMM') : '…'}` : 'Use as my repeating week'}
        </Button>
      )}
    >
      <Problem error={copy.error || template.error} />
      {copy.data ? <p className="text-sm text-zinc-700">Copied {copy.data.copied} meals.{copy.data.kept.length > 0 && ` ${copy.data.kept.length} were already logged, so they stayed as they are.`}</p> : isCopy ? (
        <>
          <FieldLabel htmlFor="week-to">Any day in the week you want</FieldLabel>
          <input id="week-to" type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
          <p className="mt-3 text-[13px] text-zinc-500">This replaces the plan for that week. Meals you've already logged are left alone.</p>
        </>
      ) : <p className="text-sm leading-relaxed text-zinc-700">Every week without its own changes will follow this one. What you've logged stays exactly as it was.</p>}
    </Sheet>
  )
}

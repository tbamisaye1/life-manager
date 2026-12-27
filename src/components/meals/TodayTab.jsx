import { ChevronLeft, ChevronRight, Dumbbell, Plus } from 'lucide-react'
import { Button, Card, ErrorState, IconButton, Loading } from '../ui'
import { dayKey, dayLabel, newKey, nextSlot, shiftDay, toStored } from '../../lib/meals'
import { useLogMeal, useMealDay, usePlanSlot, useUndoLog } from '../../hooks/useMeals'
import { Problem } from './bits'
import { LoggedLine, MealRow } from './MealRow'
import { TargetBars } from './TargetBars'

export function TodayTab({ date, setDate, open }) {
  const { data: day, isLoading, isError, isPlaceholderData, refetch } = useMealDay(date)
  const log = useLogMeal()
  const plan = usePlanSlot()
  const undo = useUndoLog()
  const today = dayKey()
  const isToday = date === today

  if (isLoading) return <Loading label="Loading your meals…" />
  if (isError) return <ErrorState message="Couldn't load your meals" onRetry={refetch} />

  const busy = log.isPending || plan.isPending || undo.isPending || isPlaceholderData
  const error = log.error || plan.error || undo.error
  const act = (mutation, body) => { [log, plan, undo].forEach((m) => m.reset()); mutation.mutate(body) }
  const next = nextSlot(day, isToday)
  const session = day.gym.find((g) => g.completed) || day.gym[0]

  const rowProps = (s) => ({
    slot: s, busy,
    note: s.slot === 'lunch' && session && ['planned', 'partial'].includes(s.status)
      ? <span className="inline-flex items-center gap-1"><Dumbbell className="h-3.5 w-3.5" /> {session.completed ? `Good after ${session.title}` : `${session.title} today`}</span> : null,
    onLog: () => act(log, { request_id: newKey(), date, slot: s.slot }),
    onLogItem: (i) => act(log, { request_id: newKey(), date, slot: s.slot, items: toStored([i]), close: false }),
    onSkip: (skipped) => act(plan, { date, slot: s.slot, skipped }),
    onClose: () => act(plan, { date, slot: s.slot, closed: true }),
    onUndo: (l) => act(undo, l.id),
    onSwap: () => open({ kind: 'swap', day, slot: s }),
    onOpen: () => open({ kind: 'meal', target: { date, slot: s.slot, slotData: s } }),
    onEditLog: (l) => open({ kind: 'meal', target: { date, slot: s.slot, slotData: s, log: l } }),
  })

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center gap-1">
        <IconButton label="Previous day" className="h-11 w-11" onClick={() => setDate(shiftDay(date, -1))}><ChevronLeft className="h-5 w-5" /></IconButton>
        <p className="flex-1 text-center text-base font-semibold text-zinc-900" aria-live="polite">{isToday ? 'Today, ' : ''}{dayLabel(date, isToday ? 'EEE d MMM' : 'EEEE d MMM')}</p>
        {!isToday && <Button className="h-11 px-3" onClick={() => setDate(today)}>Today</Button>}
        <IconButton label="Next day" className="h-11 w-11" onClick={() => setDate(shiftDay(date, 1))}><ChevronRight className="h-5 w-5" /></IconButton>
      </div>

      <Card className="p-4"><TargetBars day={day} onEditTargets={() => open({ kind: 'settings' })} /></Card>
      {error && <Problem>{error.message}. Nothing was changed, so you can try again.</Problem>}

      {next && <Card className="border-accent-200 shadow-sm"><MealRow {...rowProps(next)} featured /></Card>}

      <Card className="divide-y divide-zinc-100">
        {day.slots.map((s) => <MealRow key={s.slot} {...rowProps(s)} pinned={s.slot === next?.slot} />)}
        {day.extras.map((l) => (
          <div key={l.id} className="px-4 py-3">
            <p className="text-[13px] font-medium text-zinc-500">Extra</p>
            <LoggedLine log={l} showName busy={busy} onUndo={(x) => act(undo, x.id)} onEdit={(x) => open({ kind: 'meal', target: { date, log: x } })} />
          </div>
        ))}
      </Card>
      <Button className="h-11 w-full" onClick={() => open({ kind: 'add', recentIds: day.extras.flatMap((l) => l.items.map((i) => i.food_id)) })}><Plus className="h-4 w-4" /> Add something else I ate</Button>
    </div>
  )
}

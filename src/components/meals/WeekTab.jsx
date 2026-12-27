import { useState } from 'react'
import { ChevronLeft, ChevronRight, LineChart, MoreHorizontal } from 'lucide-react'
import { Button, Card, DropdownMenu, ErrorState, IconButton, Loading, Segmented } from '../ui'
import { cn } from '../../lib/cn'
import { addTotals, dayKey, dayLabel, gramText, kcalText, mondayOf, portionSummary, shiftDay } from '../../lib/meals'
import { useMealWeek } from '../../hooks/useMeals'
import { GroceryCard } from './GroceryCard'
import { WeekActionSheet } from './WeekActionSheet'

const MARK = { eaten: '✓ Eaten', partial: 'Some left', skipped: 'Skipped' }

/** One planned meal. Tap to swap it, or to open it once it's logged. */
function SlotButton({ day, slot, open, detail }) {
  const logged = slot.logs.length > 0
  const go = () => (logged ? open({ kind: 'meal', target: { date: day.date, slot: slot.slot, slotData: slot, ...(slot.status === 'eaten' ? { log: slot.logs[0] } : {}) } }) : open({ kind: 'swap', day, slot }))
  return (
    <button type="button" onClick={go} className="flex min-h-11 w-full flex-col justify-start px-3 py-2 text-left hover:bg-zinc-50 focus-ring">
      <span className="flex w-full justify-between gap-2 text-xs text-zinc-500">{slot.label.replace(/^(Morning|Afternoon) s/, 'S')}{MARK[slot.status] && <span className={cn(slot.status === 'eaten' && 'font-medium text-emerald-700')}>{MARK[slot.status]}</span>}</span>
      <span className={cn('block text-[13px] font-medium leading-snug text-zinc-900', detail && 'text-[15px]', slot.status === 'skipped' && 'text-zinc-400 line-through')}>{slot.name}</span>
      {detail && <span className="block text-[13px] leading-snug text-zinc-500">{portionSummary(slot.items)}</span>}
      {slot.status !== 'empty' && <span className="block text-xs tabular-nums text-zinc-500">{kcalText(slot.planned.kcal)}{detail && slot.planned.protein != null ? ` · ${gramText(slot.planned.protein)} protein` : ''}</span>}
    </button>
  )
}

const DayTotal = ({ day }) => <p className="text-[13px] tabular-nums text-zinc-500">{kcalText(day.totals.forecast.kcal)}<br />{gramText(day.totals.forecast.protein)} protein</p>

export function WeekTab({ date, setDate, open }) {
  const start = mondayOf(date)
  const { data, isLoading, isError, refetch } = useMealWeek(start)
  const [view, setView] = useState('day')
  const [action, setAction] = useState(null)
  const today = dayKey()
  if (isLoading) return <Loading label="Loading your week…" />
  if (isError) return <ErrorState message="Couldn't load your week" onRetry={refetch} />

  const days = data.days
  const selected = days.find((d) => d.date === date) || days[0]
  const withFood = days.filter((d) => d.totals.forecast.kcal > 0)
  const sum = addTotals(...withFood.map((d) => d.totals.forecast))
  const goto = (d) => () => setDate(d)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <IconButton label="Previous week" className="h-11 w-11" onClick={goto(shiftDay(date, -7))}><ChevronLeft className="h-5 w-5" /></IconButton>
        <div className="flex-1 text-center">
          <p className="text-base font-semibold text-zinc-900">{dayLabel(start, 'd MMM')} to {dayLabel(shiftDay(start, 6), 'd MMM')}</p>
          {withFood.length > 0 && <p className="text-[13px] tabular-nums text-zinc-500">Average {kcalText(sum.kcal / withFood.length)}, {gramText(sum.protein / withFood.length)} protein a day</p>}
        </div>
        {start !== mondayOf(today) && <Button className="h-11 px-3" onClick={goto(today)}>This week</Button>}
        <DropdownMenu
          trigger={<IconButton label="Week options" className="h-11 w-11"><MoreHorizontal className="h-5 w-5" /></IconButton>}
          items={[
            { key: 'copy', label: 'Copy this week', onSelect: () => setAction('copy') },
            { key: 'template', label: 'Make this my repeating week', onSelect: () => setAction('template') },
            { key: 'settings', label: 'Start date and targets', onSelect: () => open({ kind: 'settings' }) },
          ]}
        />
        <IconButton label="Next week" className="h-11 w-11" onClick={goto(shiftDay(date, 7))}><ChevronRight className="h-5 w-5" /></IconButton>
      </div>

      <GroceryCard key={start} week={start} />

      {/* Phone: one day at a time, or the whole week as a list. */}
      <div className="space-y-3 lg:hidden">
        <div className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button key={d.date} type="button" aria-pressed={d.date === selected.date} onClick={() => { setDate(d.date); setView('day') }} className={cn('flex h-14 flex-col items-center justify-center rounded-lg border text-xs focus-ring', d.date === selected.date && view === 'day' ? 'border-accent-600 bg-accent-600 text-white' : 'border-zinc-200 bg-white text-zinc-500', d.date === today && d.date !== selected.date && 'border-accent-500')}>
              {dayLabel(d.date, 'EEEEE')}<span className={cn('text-base font-semibold', !(d.date === selected.date && view === 'day') && 'text-zinc-900')}>{dayLabel(d.date, 'd')}</span>
            </button>
          ))}
        </div>
        <Segmented label="Week view" value={view} onChange={setView} options={[{ key: 'day', label: dayLabel(selected.date, 'EEEE') }, { key: 'list', label: 'Whole week' }]} />
        {(view === 'day' ? [selected] : days).map((d) => (
          <Card key={d.date} className="overflow-hidden">
            <div className="flex items-baseline justify-between bg-zinc-50 px-3 py-2 text-[13px]"><span className="font-semibold text-zinc-800">{dayLabel(d.date, 'EEEE d MMM')}</span><span className="tabular-nums text-zinc-500">{kcalText(d.totals.forecast.kcal)}, {gramText(d.totals.forecast.protein)}</span></div>
            <div className="divide-y divide-zinc-100">{d.slots.map((s) => <SlotButton key={s.slot} day={d} slot={s} open={open} detail={view === 'day'} />)}</div>
          </Card>
        ))}
      </div>

      {/* Desktop: all seven days. */}
      <div className="hidden grid-cols-7 gap-2 lg:grid">
        {days.map((d) => (
          <Card key={d.date} className={cn('flex flex-col overflow-hidden', d.date === today && 'border-accent-500')}>
            <button type="button" onClick={() => open({ kind: 'goto', date: d.date })} className="bg-zinc-50 px-3 py-2 text-left hover:bg-zinc-100 focus-ring" aria-label={`Open ${dayLabel(d.date, 'EEEE d MMMM')}`}><p className="text-sm font-semibold text-zinc-900">{dayLabel(d.date, 'EEE d')}</p><DayTotal day={d} /></button>
            <div className="grid flex-1 grid-rows-5 divide-y divide-zinc-100">{d.slots.map((s) => <SlotButton key={s.slot} day={d} slot={s} open={open} />)}</div>
          </Card>
        ))}
      </div>

        <Card className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-500"><LineChart className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><p className="text-[15px] font-semibold text-zinc-900">Trends</p><p className="text-[13px] text-zinc-500">Three weeks of food, weight and training. Check-ins are optional.</p></div>
          <Button className="h-11" onClick={() => open({ kind: 'trends' })}>Open</Button>
        </Card>
      {action && <WeekActionSheet action={action} start={start} onClose={() => setAction(null)} />}
    </div>
  )
}

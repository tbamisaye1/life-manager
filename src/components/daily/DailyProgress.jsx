import { useState } from 'react'
import { Card, ProgressBar } from '../ui'
import { cn } from '../../lib/cn'
import { dayText, longDayText, oneDecimal, percent, totals } from '../../lib/daily'
import { useDailyLog } from '../../hooks/useDaily'
import { DailyItemRow } from './DailyItemRow'

const describe = (d) => (d.total ? `${d.done} of ${d.total} done` : d.off ? 'Day off' : 'Nothing planned')

/** How it has been going: the average, two weeks of bars, and each item's share. */
export function DailyProgress({ data }) {
  const [picked, setPicked] = useState(null)
  const log = useDailyLog()
  const { average } = data
  const past = data.days.slice(-13)
  const day = data.days.find((d) => d.date === picked)
  const bars = [...past, { date: data.day, today: true, tracked: true, ...totals(data.lists) }]

  return (
    <Card className="p-4">
      <h2 className="text-[15px] font-semibold text-zinc-900">How it&apos;s going</h2>
      {average.days ? (
        <p className="mt-2 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tracking-tight text-zinc-900">{percent(average.share)}</span>
          <span className="text-sm text-zinc-500">done on an average day, about {oneDecimal(average.done)} of {oneDecimal(average.total)}</span>
        </p>
      ) : <p className="mt-1 text-sm text-zinc-500">Your average appears tomorrow, once today is finished.</p>}

      <div className="mt-4 flex h-24 gap-0.5" role="group" aria-label="Last two weeks">
        {bars.map((d) => {
          const label = `${d.today ? 'Today' : dayText(d.date)}: ${d.tracked ? describe(d) : 'No record'}`
          return (
            <button
              key={d.date} type="button" title={label} aria-label={label} aria-pressed={picked === d.date} disabled={d.today || !d.tracked}
              onClick={() => setPicked(picked === d.date ? null : d.date)}
              className={cn('group flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-md pt-1 focus-ring', !d.today && d.tracked && 'hover:bg-zinc-50', picked === d.date && 'bg-zinc-100')}
            >
              <span className={cn('flex w-full max-w-5 flex-1 items-end justify-center overflow-hidden rounded', d.total > 0 && 'bg-zinc-100')}>
                {d.off && <span className="text-[11px] text-zinc-500">off</span>}
                {d.total > 0 && <span className="w-full rounded-t bg-accent-600" style={{ height: `${(d.done / d.total) * 100}%` }} />}
              </span>
              <span className={cn('text-[11px] tabular-nums', d.today ? 'font-semibold text-zinc-900' : 'text-zinc-500')}>{Number(d.date.slice(8))}</span>
            </button>
          )
        })}
      </div>

      {day && (
        <div className="mt-3 rounded-lg border border-zinc-200 px-3 py-2">
          <p className="text-sm font-medium text-zinc-900">{longDayText(day.date)} <span className="font-normal text-zinc-500">· {describe(day)}</span></p>
          {day.items.map((i) => <DailyItemRow key={i.id} item={i} onTick={({ id, done }) => log.mutate({ date: day.date, item_id: id, done })} />)}
          {log.error && <p role="alert" className="text-sm text-red-700">{log.error.message}</p>}
        </div>
      )}
      {!day && average.days > 0 && <p className="mt-2 text-[13px] text-zinc-500">Pick a day to see it or correct it.</p>}

      {data.items.some((i) => i.total) && (
        <div className="mt-5 space-y-3 border-t border-zinc-100 pt-4">
          <h3 className="text-[13px] font-medium text-zinc-500">Last four weeks</h3>
          {data.items.filter((i) => i.total).map((i) => (
            <div key={i.id}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="truncate text-zinc-700">{i.title}</span>
                <span className="shrink-0 tabular-nums text-zinc-500">{i.done} of {i.total} days</span>
              </div>
              <ProgressBar value={(i.done / i.total) * 100} barClassName="bg-accent-600" />
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

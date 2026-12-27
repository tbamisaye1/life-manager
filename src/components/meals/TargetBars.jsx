import { atLeast, cleanNumber, gramText, kcalText, roundHalfUp } from '../../lib/meals'

function Bar({ goal, label, eaten, forecast, target, text, dp = 0, prefix }) {
  const pct = (v) => `${Math.min(100, (v / target) * 100)}%`
  const left = roundHalfUp(target, dp) - roundHalfUp(eaten, dp) // from the shown numbers, so they add up
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-zinc-500"><span className="text-lg font-bold tabular-nums text-zinc-900">{prefix}{text(eaten)}</span> of {goal} {label}</p>
        <p className="shrink-0 text-sm font-medium tabular-nums text-zinc-700">{left >= 0 ? `${text(left)} left` : `${text(-left)} over`}</p>
      </div>
      <div
        className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-zinc-100" role="progressbar" aria-label={`${label} eaten`}
        aria-valuemin={0} aria-valuemax={Math.round(target)} aria-valuenow={Math.round(Math.min(eaten, target))} aria-valuetext={`${text(eaten)} of ${text(target)}`}
      >
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent-100" style={{ width: pct(forecast) }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-accent-600 transition-[width]" style={{ width: pct(eaten) }} />
      </div>
    </div>
  )
}

/** Eaten so far (solid) and where the rest of the plan would take you (pale). */
export function TargetBars({ day, onEditTargets, compact = false }) {
  const { eaten, forecast } = day.totals
  const whole = (v) => roundHalfUp(v).toLocaleString('en-GB')
  return (
    <div className="space-y-3">
      <Bar label="kcal" goal={whole(day.targets.kcal)} eaten={eaten.kcal} forecast={forecast.kcal} target={day.targets.kcal} text={whole} prefix={atLeast(eaten, 'kcal')} />
      <Bar label="protein" dp={1} goal={`${cleanNumber(day.targets.protein)} g`} eaten={eaten.protein} forecast={forecast.protein} target={day.targets.protein} text={gramText} prefix={atLeast(eaten, 'protein')} />
      {!compact && (
        <p className="flex items-baseline justify-between gap-3 text-[13px] text-zinc-500">
          <span>If I eat the rest of my plan: <span className="font-medium tabular-nums text-zinc-700">{kcalText(forecast.kcal)}, {gramText(forecast.protein)}</span></span>
          <button type="button" onClick={onEditTargets} className="-my-2 shrink-0 py-2 font-medium text-accent-600 hover:underline focus-ring">Targets</button>
        </p>
      )}
    </div>
  )
}

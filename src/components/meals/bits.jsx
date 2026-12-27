import { useState } from 'react'
import { cn } from '../../lib/cn'
import { atLeast, cleanNumber, gramText, kcalText } from '../../lib/meals'

/** Number box that keeps what you type (including "62."), and reports a number or null. */
export function NumberField({ value, onChange, unit, label, className, invalid, placeholder, id }) {
  const [text, setText] = useState(null) // only while typing
  const shown = text ?? (value == null ? '' : cleanNumber(value))
  const bad = invalid || (text != null && text !== '' && !(Number(text.replace(',', '.')) >= 0))
  return (
    <span className={cn('inline-flex h-11 items-center gap-1 rounded-lg border bg-white px-2.5 focus-within:border-accent-500 focus-within:ring-2 focus-within:ring-accent-100', bad ? 'border-red-300' : 'border-zinc-200', className)}>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        aria-invalid={bad || undefined}
        placeholder={placeholder}
        value={shown}
        onFocus={(e) => { setText(shown); e.target.select() }}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value)
          const n = e.target.value.trim() === '' ? NaN : Number(e.target.value.replace(',', '.'))
          onChange(Number.isFinite(n) && n >= 0 ? n : null)
        }}
        className="w-full min-w-0 bg-transparent text-right text-base font-semibold tabular-nums text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-400"
      />
      {unit && <span className="shrink-0 text-[13px] text-zinc-500">{unit}</span>}
    </span>
  )
}

export function Chip({ active, className, ...props }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        'inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-lg border px-3 text-[13px] font-medium tabular-nums transition-colors focus-ring disabled:opacity-40',
        active ? 'border-accent-500 bg-accent-50 text-accent-700' : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50',
        className,
      )}
      {...props}
    />
  )
}

export function Totals({ totals, className }) {
  return (
    <span className={cn('tabular-nums', className)}>
      {atLeast(totals, 'kcal')}{kcalText(totals.kcal)} · {atLeast(totals, 'protein')}{totals.protein == null ? 'protein unknown' : `${gramText(totals.protein)} protein`}
    </span>
  )
}

export const Problem = ({ error, children }) => (error || children
  ? <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{children || error.message}</p>
  : null)

export const FieldLabel = ({ children, hint, ...props }) => (
  <label className="mb-1 block text-[13px] font-medium text-zinc-600" {...props}>{children}{hint && <span className="font-normal text-zinc-500"> {hint}</span>}</label>
)
/** Phone-friendly text input: 16px so iPhone doesn't zoom in. */
export const inputClass = 'h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 text-base text-zinc-800 placeholder:text-zinc-400 focus-ring focus:border-accent-500'

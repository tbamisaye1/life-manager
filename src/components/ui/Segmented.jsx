import { cn } from '../../lib/cn'

/** Compact one-of-many switch. `options` = [{ key, label, count? }]. */
export function Segmented({ options, value, onChange, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-zinc-200/60 p-0.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            'h-8 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors focus-ring',
            value === o.key ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600 hover:text-zinc-900',
          )}
        >
          {o.label}
          {o.count != null && <span className="ml-1.5 tabular-nums text-zinc-500">{o.count}</span>}
        </button>
      ))}
    </div>
  )
}

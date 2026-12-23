import { sectionColor } from '../../lib/reading'
import { cn } from '../../lib/cn'

/** Topics with how much is waiting in each. Click to filter, click again to clear. */
export function TopicGrid({ topics, value, onChange }) {
  const most = Math.max(...topics.map((t) => t.count), 1)
  return (
    <div role="group" aria-label="Topics" className="grid shrink-0 grid-cols-2 gap-x-3 gap-y-0.5">
      {topics.map(({ name, count }) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === name}
          onClick={() => onChange(value === name ? null : name)}
          className={cn(
            'rounded-lg px-2.5 py-1.5 text-left transition-colors focus-ring',
            value === name ? 'bg-white shadow-sm ring-1 ring-zinc-300' : 'hover:bg-zinc-100',
            value && value !== name && 'opacity-60',
          )}
        >
          <span className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="truncate font-medium text-zinc-700">{name}</span>
            <span className="tabular-nums text-zinc-500">{count}</span>
          </span>
          <span className="mt-1 block h-1 rounded-full" style={{ width: `${Math.max((count / most) * 100, 3)}%`, backgroundColor: sectionColor(name) }} aria-hidden />
        </button>
      ))}
    </div>
  )
}

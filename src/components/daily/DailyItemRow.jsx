import { Checkbox } from '../ui'
import { cn } from '../../lib/cn'

/** Tick box and title share one large target; `children` sits on the right. */
export function DailyItemRow({ item, onTick, disabled, children, className }) {
  return (
    <div className={cn('flex min-h-11 items-center gap-1', className)}>
      <label className={cn('flex min-w-0 flex-1 items-center gap-3 self-stretch', disabled ? 'opacity-50' : 'cursor-pointer')}>
        <Checkbox checked={item.done} onChange={(done) => !disabled && onTick({ id: item.id, done })} label={item.title} className="h-5 w-5" />
        <span className={cn('min-w-0 py-2 text-[15px] leading-snug', item.done ? 'text-zinc-400 line-through' : 'text-zinc-800')}>{item.title}</span>
      </label>
      {children}
    </div>
  )
}

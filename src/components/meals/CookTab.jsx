import { ExternalLink } from 'lucide-react'
import { Checkbox } from '../ui'
import { cn } from '../../lib/cn'
import { qtyText } from '../../lib/meals'

function TickRow({ checked, onToggle, number, children }) {
  return (
    <li>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
        <Checkbox checked={Boolean(checked)} onChange={onToggle} className="mt-0.5 h-5 w-5" label={typeof children === 'string' ? children : 'Done'} />
        <span className={cn('text-[15px] leading-relaxed text-zinc-800', checked && 'text-zinc-400 line-through')}>
          {number && <span className="mr-1.5 font-semibold tabular-nums text-zinc-500">{number}.</span>}{children}
        </span>
      </label>
    </li>
  )
}

const LINKS = [
  ['Cooking safely', 'https://www.gov.uk/food-hygiene-businesses/cooking'],
  ['Home food facts', 'https://www.gov.uk/government/publications/home-food-fact-checker/home-food-fact-checker'],
]

/** Two checklists: what to get out, then numbered steps. */
export function CookTab({ items, steps, ticks }) {
  const safety = steps.some((s) => /75°C|leftover/i.test(s))
  return (
    <div className="space-y-5">
      <section>
        <h3 className="text-sm font-semibold text-zinc-900">Ingredients</h3>
        <ul>{items.filter((i) => i.qty > 0).map((i) => (
          <TickRow key={i.key} checked={ticks.ticks[`i:${i.food_id || i.key}`]} onToggle={() => ticks.toggle(`i:${i.food_id || i.key}`)}>{`${qtyText(i)} ${i.name.toLowerCase()}${i.state ? `, ${i.state}` : ''}`}</TickRow>
        ))}</ul>
      </section>
      <section>
        <h3 className="text-sm font-semibold text-zinc-900">Cooking steps</h3>
        {steps.length
          ? <ol>{steps.map((s, n) => <TickRow key={n} number={n + 1} checked={ticks.ticks[`s:${n}`]} onToggle={() => ticks.toggle(`s:${n}`)}>{s}</TickRow>)}</ol>
          : <p className="py-2 text-sm text-zinc-500">No steps saved. Add some by editing the recipe.</p>}
      </section>
      <p className="text-[13px] text-zinc-500">
        Ticks are only for cooking. They don't log food.{' '}
        <button type="button" className="font-medium text-accent-600 hover:underline focus-ring" onClick={ticks.clear}>Clear ticks</button>
      </p>
      {safety && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {LINKS.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-600 hover:underline focus-ring">{label} (GOV.UK) <ExternalLink className="h-3 w-3" /></a>)}
        </p>
      )}
    </div>
  )
}

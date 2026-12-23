import { ShoppingCart } from 'lucide-react'
import { SectionCard } from '../shared/SectionCard'
import { AddShoppingBar } from './AddShoppingBar'
import { ShoppingRow } from './ShoppingRow'

/** Dashboard shopping: soonest first, then the wishlist, with a quick add. */
export function ShoppingCard({ items, onToggle, onOpen }) {
  const shown = items.slice(0, 5)
  return (
    <SectionCard title="Shopping" icon={ShoppingCart} count={items.length} to="/shopping">
      <div className="divide-y divide-zinc-100">
        {shown.map((t) => (
          <ShoppingRow key={t.id} task={t} onToggle={onToggle} onOpen={onOpen} action={<span className="shrink-0 text-xs text-zinc-400">Someday</span>} />
        ))}
        <div className="px-3 py-3"><AddShoppingBar defaultWhen="week" /></div>
      </div>
    </SectionCard>
  )
}

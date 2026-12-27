import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Plus, ShoppingCart } from 'lucide-react'
import { Button, Card, Spinner } from '../ui'
import { dayKey, shiftDay } from '../../lib/meals'
import { useMealShopping, useSyncShopping } from '../../hooks/useMeals'
import { GrocerySheet } from './GrocerySheet'
import { syncNote } from './groceryText'

/** This week's groceries, one tap from the Shopping page. */
export function GroceryCard({ week }) {
  const today = dayKey()
  const from = today > week ? today : week
  const { data, isError, refetch } = useMealShopping(week, from)
  const sync = useSyncShopping()
  const [reviewing, setReviewing] = useState(false)
  if (from > shiftDay(week, 6)) return null // a past week needs no groceries

  const parts = data?.rows.flatMap((r) => r.parts) || []
  const missing = parts.filter((p) => p.to_buy > 0)
  const fresh = missing.filter((p) => !p.on_list).length
  const listed = data?.synced && !fresh
  const peek = missing.map((p) => p.name).join(', ')

  return (
    <Card className="border-accent-200 bg-gradient-to-br from-accent-50 to-white p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-100 text-accent-700"><ShoppingCart className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-zinc-900">Groceries{data && missing.length > 0 && <span className="ml-1.5 font-normal tabular-nums text-zinc-500">{missing.length} to buy</span>}</p>
          <p className="truncate text-[13px] text-zinc-600">{isError ? "Couldn't work out your list" : !data ? 'Adding up your meals…' : missing.length ? peek : 'You have everything for this week'}</p>
        </div>
        <Button className="h-11 shrink-0 px-3" disabled={!data} onClick={() => setReviewing(true)}>Check</Button>
        {isError ? <Button className="h-11 max-sm:w-full" onClick={() => refetch()}>Try again</Button> : (
          <Button variant="primary" className="h-11 whitespace-nowrap max-sm:w-full" disabled={!data || sync.isPending || (!missing.length && !data.synced)} onClick={() => sync.mutate({ week, from })}>
            {sync.isPending ? <><Spinner className="text-white" /> Adding…</> : listed ? <><Check className="h-4 w-4" /> Update my Shopping list</> : <><Plus className="h-4 w-4" /> Add {fresh || ''} to my Shopping list</>}
          </Button>
        )}
      </div>
      {sync.error && <p role="alert" className="mt-2 text-[13px] text-red-700">{sync.error.message}. Try again; it won't add anything twice.</p>}
      {(sync.data || data?.synced) && !sync.error && (
        <p role="status" className="-mb-2 mt-1 flex items-center justify-between gap-2 text-[13px] text-zinc-600">
          <span>{sync.data ? syncNote(sync.data) : 'This week is on your Shopping page.'}</span>
          <Link to="/shopping" className="inline-flex h-11 shrink-0 items-center gap-1 rounded font-medium text-accent-600 hover:underline focus-ring">Open Shopping <ArrowRight className="h-3.5 w-3.5" /></Link>
        </p>
      )}
      {reviewing && <GrocerySheet week={week} from={from} onClose={() => setReviewing(false)} />}
    </Card>
  )
}

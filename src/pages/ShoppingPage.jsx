import { useMemo, useState } from 'react'
import { CalendarClock, Heart, Plus, Repeat, ShoppingCart } from 'lucide-react'
import { Button, Card, EmptyState, ErrorState, Loading, NavPageHeader } from '../components/ui'
import { SectionCard } from '../components/shared/SectionCard'
import { AddShoppingBar } from '../components/shopping/AddShoppingBar'
import { NewSetModal } from '../components/shopping/NewSetModal'
import { SetCard } from '../components/shopping/SetCard'
import { ShoppingRow } from '../components/shopping/ShoppingRow'
import { TaskDetailModal } from '../components/tasks/TaskDetailModal'
import { tasks as tasksResource } from '../hooks/resources'
import { useToggleTask } from '../hooks/useTaskActions'
import { groupShopping, WHEN } from '../lib/shopping'

const Empty = ({ children }) => <p className="px-4 py-6 text-center text-sm text-zinc-400">{children}</p>

export default function ShoppingPage() {
  const { data: tasks = [], isLoading, isError, refetch } = tasksResource.useList()
  const update = tasksResource.useUpdate()
  const toggle = useToggleTask()
  const [selected, setSelected] = useState(null)
  const [adding, setAdding] = useState(false)
  const [openSet, setOpenSet] = useState(null) // one repeat order open at a time
  const { sets, dated, wishlist, bought } = useMemo(() => groupShopping(tasks), [tasks])

  if (isLoading) return <Loading label="Loading your shopping…" />
  if (isError) return <ErrorState message="Couldn't load your shopping" onRetry={refetch} />

  const row = (t, action) => <ShoppingRow key={t.id} task={t} onToggle={toggle} onOpen={setSelected} action={action} />
  const thisWeek = WHEN.find((w) => w.key === 'week')

  return (
    // On wide screens the page fits the window and each column scrolls by itself.
    <div className="flex flex-col lg:h-[calc(100dvh-7.5rem)] lg:min-h-[34rem]">
      <NavPageHeader
        path="/shopping"
        subtitle="What to buy soon, what you reorder, and what you'd like one day."
        actions={<Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Repeat order</Button>}
      />

      <Card className="mb-6 shrink-0 p-4"><AddShoppingBar /></Card>

      <div className="grid grid-cols-1 gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-2 lg:grid-rows-[minmax(0,1fr)]">
        <div className="space-y-6 lg:overflow-y-auto lg:pb-1">
          <SectionCard title="Buy by a date" icon={CalendarClock} count={dated.length}>
            {dated.length ? <div className="divide-y divide-zinc-100">{dated.map((t) => row(t))}</div> : <Empty>Nothing with a deadline.</Empty>}
          </SectionCard>

          <SectionCard title="Wishlist" icon={Heart} count={wishlist.length}>
            {wishlist.length ? (
              <div className="divide-y divide-zinc-100">
                {wishlist.map((t) => row(t, (
                  <Button size="sm" variant="ghost" className="shrink-0 px-2 text-xs" onClick={() => update.mutate({ id: t.id, due_date: thisWeek.date() })}>
                    Buy this week
                  </Button>
                )))}
              </div>
            ) : <Empty>Add things you'd like eventually. No date needed.</Empty>}
          </SectionCard>

          {bought.length > 0 && (
            <SectionCard title="Recently bought" icon={ShoppingCart}>
              <div className="divide-y divide-zinc-100">{bought.map((t) => row(t))}</div>
            </SectionCard>
          )}
        </div>

        <section className="space-y-2 lg:overflow-y-auto lg:pb-1">
          <div className="flex items-center gap-2 px-1">
            <Repeat className="h-4 w-4 text-zinc-400" />
            <h2 className="text-sm font-semibold text-zinc-700">Repeat orders</h2>
            <span className="text-sm text-zinc-400">{sets.length}</span>
          </div>
          {sets.length ? (
            <Card className="divide-y divide-zinc-100 overflow-hidden">
              {sets.map((s) => (
                <SetCard
                  key={s.id}
                  set={s}
                  allTasks={tasks}
                  open={openSet === s.id}
                  onToggle={() => setOpenSet(openSet === s.id ? null : s.id)}
                  onEdit={setSelected}
                />
              ))}
            </Card>
          ) : (
            <EmptyState
              icon={Repeat}
              title="Save an order you repeat"
              description="Put your Walgreens skincare in one set and it comes back every few weeks."
              action={<Button onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Repeat order</Button>}
            />
          )}
        </section>
      </div>

      {adding && <NewSetModal onClose={() => setAdding(false)} />}
      <TaskDetailModal key={selected?.id} task={selected} open={!!selected} onClose={() => setSelected(null)} />
    </div>
  )
}

import { Plus } from 'lucide-react'
import { Button, EmptyState, ErrorState, Loading, NavPageHeader } from '../components/ui'
import { DailyList } from '../components/daily/DailyList'
import { DailyProgress } from '../components/daily/DailyProgress'
import { useAddDailyItem, useDaily } from '../hooks/useDaily'

export default function DailyPage() {
  const { data, isLoading, isError, refetch } = useDaily()
  const add = useAddDailyItem()
  if (isLoading) return <Loading label="Loading your day…" />
  if (isError && !data) return <ErrorState message="Couldn't load Daily" onRetry={refetch} />
  const newList = (title) => add.mutate({ title, is_daily: 1 })

  return (
    <div className="mx-auto max-w-5xl">
      <NavPageHeader
        path="/daily"
        subtitle="Starts fresh every day. Nothing carries over."
        actions={data.lists.length > 0 && <Button onClick={() => newList('New list')} disabled={add.isPending}><Plus className="h-4 w-4" /> New list</Button>}
      />
      {add.error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{add.error.message}</p>}
      {data.lists.length ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <div className="space-y-4">{data.lists.map((l) => <DailyList key={l.id} list={l} today={l.day} />)}</div>
          <DailyProgress data={data} />
        </div>
      ) : (
        <EmptyState title="What do you want to do every day?" description="Make a list, tick it off, and it starts again tomorrow." action={<Button variant="primary" onClick={() => newList('Daily')}><Plus className="h-4 w-4" /> Start a list</Button>} />
      )}
    </div>
  )
}

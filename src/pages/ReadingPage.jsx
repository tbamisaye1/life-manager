import { useMemo, useState } from 'react'
import { BookOpenText, Shuffle } from 'lucide-react'
import { Button, Card, EmptyState, ErrorState, Loading, NavPageHeader } from '../components/ui'
import { ReadingRow } from '../components/reading/ReadingRow'
import { reading as readingResource } from '../hooks/resources'
import { dayLabel, sectionColor, SECTION_ORDER } from '../lib/reading'
import { cn } from '../lib/cn'

const VIEWS = [
  { key: 'unread', label: 'To read', test: (i) => !i.read_at },
  { key: 'saved', label: 'Starred', test: (i) => !!i.saved },
  { key: 'read', label: 'Read', test: (i) => !!i.read_at },
]
const TIMES = [5, 10, 20]
const PAGE = 20

const chip = (active) => cn(
  'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors focus-ring',
  active ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200',
)

export default function ReadingPage() {
  const { data: items = [], isLoading, isError, refetch } = readingResource.useList()
  const update = readingResource.useUpdate()
  const [view, setView] = useState('unread')
  const [minutes, setMinutes] = useState(null)
  const [section, setSection] = useState(null)
  const [limit, setLimit] = useState(PAGE)
  const [pickedId, setPickedId] = useState(null)

  const inView = useMemo(() => items.filter(VIEWS.find((v) => v.key === view).test), [items, view])
  const sections = useMemo(() => {
    const present = new Set(inView.map((i) => i.section).filter(Boolean))
    return [...SECTION_ORDER.filter((s) => present.has(s)), ...[...present].filter((s) => !SECTION_ORDER.includes(s))]
  }, [inView])
  const matching = inView.filter((i) => (!minutes || (i.minutes && i.minutes <= minutes)) && (!section || i.section === section))
  const picked = matching.find((i) => i.id === pickedId)

  const days = useMemo(() => {
    const groups = new Map()
    for (const i of matching.slice(0, limit)) groups.set(i.date, [...(groups.get(i.date) || []), i])
    return [...groups].sort(([a], [b]) => b.localeCompare(a))
  }, [matching, limit])

  if (isLoading) return <Loading label="Loading your reading…" />
  if (isError) return <ErrorState message="Couldn't load your reading" onRetry={refetch} />

  const choose = (setter) => (value) => { setter(value); setLimit(PAGE); setPickedId(null) }
  const pick = () => {
    const pool = matching.filter((i) => i.id !== pickedId)
    if (pool.length) setPickedId(pool[Math.floor(Math.random() * pool.length)].id)
  }

  return (
    <div className="mx-auto max-w-3xl">
      <NavPageHeader
        path="/reading"
        subtitle="Everything your daily brief picked out for you."
        actions={matching.length > 1 && <Button onClick={pick}><Shuffle className="h-4 w-4" /> Pick one</Button>}
      />

      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" aria-pressed={view === v.key} onClick={() => { choose(setView)(v.key); setSection(null) }} className={chip(view === v.key)}>
              {v.label} <span className="tabular-nums opacity-70">{items.filter(v.test).length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-zinc-500">I have</span>
          {TIMES.map((t) => (
            <button key={t} type="button" aria-pressed={minutes === t} onClick={() => choose(setMinutes)(minutes === t ? null : t)} className={chip(minutes === t)}>
              {t} min
            </button>
          ))}
        </div>
        {sections.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {sections.map((s) => (
              <button key={s} type="button" aria-pressed={section === s} onClick={() => choose(setSection)(section === s ? null : s)} className={chip(section === s)}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: sectionColor(s) }} aria-hidden /> {s}
              </button>
            ))}
          </div>
        )}
      </div>

      {picked && (
        <section className="mb-6 space-y-2" aria-live="polite">
          <h2 className="px-1 text-sm font-semibold text-zinc-700">Read this one</h2>
          <Card className="overflow-hidden border-accent-200 ring-2 ring-accent-100"><ReadingRow item={picked} onUpdate={update.mutate} /></Card>
        </section>
      )}

      {matching.length === 0 ? (
        <EmptyState
          icon={BookOpenText}
          title={inView.length ? 'Nothing matches' : view === 'unread' ? "You're all caught up" : 'Nothing here yet'}
          description={inView.length ? 'Try more time or another topic.' : view === 'unread' ? 'Tomorrow morning\'s brief will add more.' : undefined}
        />
      ) : (
        <div className="space-y-6">
          {days.map(([date, list]) => (
            <section key={date} className="space-y-2">
              <h2 className="px-1 text-sm font-semibold text-zinc-700">{dayLabel(date)}</h2>
              <Card className="overflow-hidden">
                <div className="divide-y divide-zinc-100">
                  {list.map((i) => <ReadingRow key={i.id} item={i} onUpdate={update.mutate} />)}
                </div>
              </Card>
            </section>
          ))}
          {matching.length > limit && (
            <div className="text-center"><Button onClick={() => setLimit(limit + PAGE)}>Show more ({matching.length - limit} left)</Button></div>
          )}
        </div>
      )}
    </div>
  )
}

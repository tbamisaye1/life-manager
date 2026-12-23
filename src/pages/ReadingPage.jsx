import { useEffect, useMemo, useState } from 'react'
import { BookOpenText, Shuffle } from 'lucide-react'
import { Button, EmptyState, ErrorState, Input, Loading, Segmented } from '../components/ui'
import { ReadingCover } from '../components/reading/ReadingCover'
import { ReadingList } from '../components/reading/ReadingList'
import { TopicGrid } from '../components/reading/TopicGrid'
import { reading as readingResource } from '../hooks/resources'
import { SECTION_ORDER } from '../lib/reading'

const VIEWS = {
  unread: { label: 'To read', test: (i) => !i.read_at },
  saved: { label: 'Starred', test: (i) => !!i.saved },
  read: { label: 'Read', test: (i) => !!i.read_at },
}
const TIMES = [{ key: 0, label: 'Any length' }, { key: 5, label: '5 min' }, { key: 10, label: '10' }, { key: 20, label: '20' }]
const KEYS = [['↑ ↓', 'move'], ['O', 'open'], ['D', 'done'], ['S', 'star']]

const rank = (s) => (SECTION_ORDER.includes(s) ? SECTION_ORDER.indexOf(s) : SECTION_ORDER.length)
const matches = (item, q) => [item.title, item.why, item.source, item.author, item.topic].some((v) => v?.toLowerCase().includes(q))

/** Reader layout: pick from the list, read from the cover. Fits one screen; only the list scrolls. */
export default function ReadingPage() {
  const { data: items = [], isLoading, isError, refetch } = readingResource.useList()
  const update = readingResource.useUpdate()
  const [view, setView] = useState('unread')
  const [minutes, setMinutes] = useState(0)
  const [topic, setTopic] = useState(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [lastDone, setLastDone] = useState(null)

  // Everything except the topic filter, so each topic can show its own count.
  const pool = useMemo(() => {
    const q = query.trim().toLowerCase()
    return items
      .filter((i) => VIEWS[view].test(i) && (!minutes || (i.minutes && i.minutes <= minutes)) && (!q || matches(i, q)))
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [items, view, minutes, query])
  const topics = useMemo(() => {
    const counts = new Map(items.filter((i) => i.section).map((i) => [i.section, 0]))
    for (const i of pool) if (i.section) counts.set(i.section, counts.get(i.section) + 1)
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => rank(a.name) - rank(b.name))
  }, [items, pool])
  const list = useMemo(() => (topic ? pool.filter((i) => i.section === topic) : pool), [pool, topic])
  const days = useMemo(() => {
    const groups = new Map()
    for (const i of list) groups.set(i.date, [...(groups.get(i.date) || []), i])
    return [...groups]
  }, [list])

  const index = Math.max(0, list.findIndex((i) => i.id === selectedId))
  const current = list[index]

  const move = (step) => {
    const next = list[index + step]
    if (next) setSelectedId(next.id)
  }
  const toggleRead = () => {
    const neighbour = list[index + 1] || list[index - 1]
    if (view !== 'saved' && neighbour) setSelectedId(neighbour.id) // it is about to leave this list
    setLastDone(current.read_at ? null : current)
    update.mutate({ id: current.id, read: !current.read_at })
  }
  const toggleStar = () => update.mutate({ id: current.id, saved: !current.saved })
  const undo = () => {
    update.mutate({ id: lastDone.id, read: false })
    setSelectedId(lastDone.id)
    setLastDone(null)
  }
  const surprise = () => {
    const others = list.filter((i) => i.id !== current.id)
    setSelectedId(others[Math.floor(Math.random() * others.length)].id)
  }

  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable
      if (typing || e.metaKey || e.ctrlKey || e.altKey || !current || document.querySelector('[role="dialog"]')) return
      const act = {
        ArrowDown: () => move(1), j: () => move(1),
        ArrowUp: () => move(-1), k: () => move(-1),
        o: () => window.open(current.url, '_blank', 'noopener'),
        d: toggleRead, s: toggleStar,
      }[e.key]
      if (!act) return
      e.preventDefault()
      act()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (isLoading) return <Loading label="Loading your reading…" />
  if (isError) return <ErrorState message="Couldn't load your reading" onRetry={refetch} />

  const filtered = !!(minutes || topic || query.trim())
  const views = Object.entries(VIEWS).map(([key, v]) => ({ key, label: v.label, count: items.filter(v.test).length }))

  return (
    // 7.5rem = top bar + the shell's vertical padding.
    <div className="flex min-h-[calc(100dvh-7.5rem)] flex-col gap-4 lg:h-[calc(100dvh-7.5rem)] lg:min-h-[32rem]">
      <h1 className="sr-only">Reading</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Show" options={views} value={view} onChange={(v) => { setView(v); setTopic(null) }} />
        <Segmented label="Time you have" options={TIMES} value={minutes} onChange={setMinutes} />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find in your reading" aria-label="Find in your reading" className="min-w-36 flex-1" />
        <Button onClick={surprise} disabled={list.length < 2}><Shuffle className="h-4 w-4" /> Surprise me</Button>
      </div>

      {!current ? (
        <EmptyState
          icon={BookOpenText}
          title={filtered ? 'Nothing matches' : view === 'unread' ? "You're all caught up" : 'Nothing here yet'}
          description={filtered ? 'Try more time or another topic.' : view === 'unread' ? "Tomorrow morning's brief will add more." : undefined}
          action={filtered && <Button onClick={() => { setMinutes(0); setTopic(null); setQuery('') }}>Clear filters</Button>}
        />
      ) : (
        <div className="flex flex-1 flex-col gap-4 lg:min-h-0 lg:flex-row-reverse">
          <div className="flex flex-col gap-4 lg:min-h-0 lg:flex-[6]">
            <ReadingCover item={current} onRead={toggleRead} onStar={toggleStar} />
            {topics.length > 1 && <TopicGrid topics={topics} value={topic} onChange={setTopic} />}
          </div>
          <div className="flex h-[26rem] flex-col gap-2 lg:h-auto lg:min-h-0 lg:flex-[5]">
            <ReadingList days={days} selectedId={current.id} onSelect={setSelectedId} />
            <div className="flex h-7 items-center justify-between gap-3 px-1 text-xs text-zinc-500">
              {lastDone ? (
                <>
                  <span className="truncate" role="status">Done: {lastDone.title}</span>
                  <button type="button" onClick={undo} className="shrink-0 rounded font-semibold text-accent-600 hover:underline focus-ring">Undo</button>
                </>
              ) : (
                <>
                  <span className="tabular-nums">{index + 1} of {list.length}</span>
                  <span className="hidden gap-3 lg:flex">
                    {KEYS.map(([key, what]) => <span key={key}><kbd className="font-sans font-semibold text-zinc-700">{key}</kbd> {what}</span>)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

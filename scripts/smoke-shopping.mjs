#!/usr/bin/env node
/**
 * Smoke tests for shopping + reading (API + MCP), in-process on a throwaway
 * local database. Run: npm run smoke:shopping
 */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'

process.env.DATABASE_URL = ''
process.env.APP_PIN = '246810'
process.env.MCP_TOKEN = ''
process.env.LM_DB_SLOT = 'shopping-test'
rmSync(new URL('../server/db/life-manager-slot-shopping-test.pglite', import.meta.url), { recursive: true, force: true })

const { app } = await import('../server/app.js')
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api`

async function api(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer 246810' },
    body: body && JSON.stringify(body),
  })
  return res.text().then((t) => (t.startsWith('event:') || t.startsWith('data:') ? JSON.parse(t.slice(t.indexOf('{'))) : JSON.parse(t)))
}
async function tool(name, args = {}) {
  const r = await api('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
  assert.ok(r.result && !r.result.isError, `${name}: ${JSON.stringify(r)}`)
  return JSON.parse(r.result.content[0].text)
}
const day = (offset) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const task = (id) => api('GET', `/tasks/${id}`)

try {
  // Wishlist stays off the to-do lists; dated shopping sits with tasks.
  const wish = (await tool('add_shopping', { items: ['Test power bank'] })).added[0]
  const soon = (await tool('add_shopping', { items: ['Test charger'], due_date: day(3) })).added[0]
  const openIds = (await tool('list_tasks', { filter: 'open', limit: 100 })).tasks.map((t) => t.id)
  assert.ok(openIds.includes(soon.id) && !openIds.includes(wish.id))
  assert.ok((await tool('get_today')).due_this_week.some((t) => t.id === soon.id))
  let today = await api('GET', '/today')
  assert.ok(today.dueThisWeek.some((t) => t.id === soon.id))
  assert.deepEqual(today.shopping.map((t) => t.id).slice(0, 2), [soon.id, wish.id])
  assert.equal(today.counts.shoppingDue, 1)
  await tool('complete_task', { id: soon.id })
  assert.equal((await task(soon.id)).status, 'done')

  // Repeat order: created once, items added without duplicates.
  const made = await tool('add_shopping', { set: 'Test Walgreens', items: ['Cleanser', 'SPF'], due_date: day(-5), repeat_every_weeks: 4 })
  assert.equal(made.set.repeats, 'Every 4 weeks')
  const more = await tool('add_shopping', { set: 'test walgreens', items: ['spf', 'Retinol'] })
  assert.ok(!more.set.created && more.set.id === made.set.id)
  assert.deepEqual(more.added.map((i) => i.title), ['Retinol'])

  // Ordered 5 days late: next is 4 weeks from today, items unticked, no Yale-recess skipping.
  await api('PATCH', `/tasks/${made.added[0].id}`, { status: 'done' })
  await api('PATCH', `/tasks/${made.set.id}`, { status: 'done' })
  let set = await task(made.set.id)
  assert.equal(set.due_date.slice(0, 10), day(28))
  assert.equal(set.status, 'todo')
  assert.equal(set.subtask_done, 0)
  // Same through MCP, and ordering early also counts from today.
  assert.equal((await tool('complete_task', { id: made.set.id })).due_date.slice(0, 10), day(28))
  const listed = await tool('list_shopping')
  assert.equal(listed.sets[0].items.length, 3)
  assert.deepEqual(listed.wishlist.map((t) => t.id), [wish.id])

  // Interval survives unrelated edits, and update_task can change it.
  await tool('update_task', { id: made.set.id, repeat_until: '2099-01-01' })
  assert.match((await task(made.set.id)).recurrence, /"interval":4/)
  await tool('update_task', { id: made.set.id, repeat_every: 3 })
  assert.match((await task(made.set.id)).recurrence, /"interval":3/)

  // Ordinary weekly tasks are untouched by any of this: due date + 7 days.
  const weekly = await api('POST', '/tasks', { title: 'Test weekly', due_date: '2026-09-14', recurrence: 'weekly' })
  assert.equal(weekly.recurrence, 'weekly')
  assert.equal((await api('PATCH', `/tasks/${weekly.id}`, { status: 'done' })).due_date.slice(0, 10), '2026-09-21')

  // Reading: dedupe by link, refuse unsafe links, read + star.
  const items = [
    { title: 'A', url: 'https://example.com/a', minutes: 5, section: 'Writing' },
    { title: 'B', url: 'https://example.com/b', minutes: 30 },
    { title: 'Bad', url: 'javascript:alert(1)' },
  ]
  const first = await tool('add_reading', { items, date: '2026-12-22' })
  assert.deepEqual([first.added, first.invalid.length], [2, 1])
  assert.deepEqual((await tool('add_reading', { items: items.slice(0, 2) })).skipped, ['A', 'B'])
  const short = await tool('list_reading', { max_minutes: 10 })
  assert.deepEqual(short.items.map((i) => i.title), ['A'])
  await tool('update_reading', { ids: [short.items[0].id], read: true, saved: true })
  today = await api('GET', '/today')
  assert.deepEqual([today.reading.unread, today.reading.next[0].title], [1, 'B'])
  assert.equal((await tool('list_reading', { status: 'saved' })).total, 1)

  assert.equal((await tool('search', { query: 'example' })).query, 'example')
  assert.equal((await tool('list_reading', { query: 'b' })).total, 1)
  assert.equal((await tool('get_today')).reading.unread, 1)
  assert.deepEqual((await tool('remove_reading', { ids: [today.reading.next[0].id, 'nope'] })).removed, ['B'])

  // Everyday edits by name, including items inside a set.
  const edit = (args) => tool('update_shopping', args)
  assert.equal((await edit({ name: 'cleanser', bought: true })).result, 'ticked off')
  assert.equal((await tool('list_shopping')).sets[0].items.find((i) => i.title === 'Cleanser').ticked, true)
  await edit({ name: 'cleanser', bought: false })
  assert.equal((await edit({ name: 'power bank', due_date: day(2), notes: 'Anker' })).due_date.slice(0, 10), day(2))
  assert.equal((await edit({ name: 'power bank', due_date: '' })).due_date, null)
  assert.equal((await edit({ name: 'walgreens', repeat_every_weeks: 3, bought: true })).due_date.slice(0, 10), day(21))
  assert.equal((await edit({ name: 'test charger', bought: false })).ok, true) // bought earlier, put back
  assert.equal((await edit({ name: 'cleanser', due_date: day(2) })).ok, false)
  assert.equal((await edit({ name: 'test' })).matches.length, 3) // ambiguous: ask, never guess
  assert.equal((await tool('remove_shopping', { name: 'test' })).ok, false)
  assert.equal((await task(weekly.id)).title, 'Test weekly') // ordinary tasks are out of reach
  await tool('remove_shopping', { name: 'power bank' })
  await tool('remove_shopping', { name: 'walgreens' })
  const left = await tool('list_shopping')
  assert.deepEqual([left.sets.length, left.wishlist.length, left.buy_by_date.length], [0, 0, 1])

  // The in-app assistant gets the same tools.
  const { buildTools } = await import('../server/lib/assistant/tools.js')
  const names = buildTools(() => {}).map((t) => t.name)
  assert.equal(new Set(names).size, names.length)
  for (const n of ['add_shopping', 'update_shopping', 'remove_shopping', 'list_reading', 'remove_reading']) assert.ok(names.includes(n), n)

  console.log('✓ shopping + reading smoke passed')
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}

#!/usr/bin/env node
/** Daily lists: reset, history, days off and MCP ticking, on a throwaway local database. */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'

const slot = 'daily-test'
const wipe = () => rmSync(new URL(`../server/db/life-manager-slot-${slot}.pglite`, import.meta.url), { recursive: true, force: true })
wipe()
// dotenv keeps values that are already set, so this can never reach production.
Object.assign(process.env, { DATABASE_URL: '', APP_PIN: '', LM_DB_SLOT: slot })
const { app } = await import('../server/app.js')
const { db } = await import('../server/db/index.js')
const { addDays, weekdayOf } = await import('../server/lib/mealStore.js')

const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api`
const call = async (method, path, body) => {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: body && JSON.stringify(body) })
  const text = await res.text()
  const json = JSON.parse(text.match(/^data: (.*)$/m)?.[1] || text)
  assert.ok(res.ok || body?.expectFail, `${method} ${path}: ${text}`)
  return json
}
const get = (p) => call('GET', p)
const post = (p, b) => call('POST', p, b)
const patch = (p, b) => call('PATCH', p, b)
const mcp = async (name, args) => JSON.parse((await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result.content[0].text)
/** Pretend the ticks on screen were made `n` days ago. */
const rewind = (n) => db.prepare('UPDATE tasks SET daily_day = ? WHERE is_daily = 1').run(addDays(today, -n))
const task = async (id) => (await get('/tasks')).find((t) => t.id === id)
const list = async () => (await get('/daily')).lists[0]
let today
let n = 0
const ok = (name) => console.log(`  ✓ ${++n} ${name}`)

try {
  assert.deepEqual((await get('/daily')).lists, [])
  const parent = await post('/tasks', { title: 'Daily', is_daily: 1 })
  const items = []
  for (const title of ['A', 'B', 'C', 'D']) items.push(await post('/tasks', { title, parent_id: parent.id }))
  const [a, b, c, d] = items.map((i) => i.id)
  let day = await get('/daily')
  today = day.day
  assert.equal(day.lists[0].total, 4)
  assert.equal((await task(parent.id)).due_date.slice(0, 10), today)
  ok('a new list is due today with four items')

  await patch(`/tasks/${a}`, { status: 'done' })
  await patch(`/tasks/${b}`, { status: 'done' })
  await rewind(1)
  await Promise.all([get('/tasks'), get('/daily'), get('/today'), get('/tasks')])
  day = await get('/daily')
  assert.equal(day.lists[0].done, 0)
  assert.deepEqual([day.days.at(-1).done, day.days.at(-1).total], [2, 4])
  assert.equal((await task(parent.id)).due_date.slice(0, 10), today)
  const board = await get('/today')
  assert.ok(![...board.overdue, ...board.dueToday, ...board.dueThisWeek].some((t) => t.id === parent.id))
  ok('a new day clears the ticks, files 2 of 4, and is never overdue')

  await patch(`/tasks/${c}`, { status: 'done' })
  await rewind(4)
  day = await get('/daily')
  assert.deepEqual(day.days.slice(-4).map((x) => `${x.done}/${x.total}`), ['1/4', '0/4', '0/4', '2/4'])
  assert.equal(day.average.days, 4)
  assert.equal(day.average.share, 0.1875)
  ok('days nobody opened the app count as missed, and filed days are not overwritten')

  const yesterday = addDays(today, -1)
  day = await post('/daily/log', { date: yesterday, item_id: d, done: true })
  assert.equal(day.days.at(-1).done, 3)
  day = await patch(`/daily/${parent.id}/rule`, { off: addDays(today, -2) })
  assert.equal(day.days.at(-2).off, true)
  assert.equal(day.average.days, 3)
  day = await patch(`/daily/${parent.id}/rule`, { on: addDays(today, -2) })
  assert.equal(day.average.days, 4)
  ok('past days can be corrected or taken off, and put back')

  for (const id of [a, b, c]) await patch(`/tasks/${id}`, { status: 'done' })
  assert.equal((await task(parent.id)).status, 'todo')
  await patch(`/daily/${d}/rule`, { off: today })
  assert.equal((await task(parent.id)).status, 'done')
  assert.equal((await list()).total, 3)
  await patch(`/daily/${d}/rule`, { on: today })
  assert.equal((await task(parent.id)).status, 'todo')
  ok('skipping the last open item finishes the day')

  await patch(`/tasks/${parent.id}`, { status: 'done' })
  assert.equal((await list()).done, 4)
  await patch(`/tasks/${parent.id}`, { status: 'todo' })
  assert.equal((await list()).done, 0)
  ok('ticking the task itself ticks and unticks the whole list')

  await patch(`/daily/${parent.id}/rule`, { off: today })
  let l = await list()
  assert.deepEqual([l.on, l.off, l.total, l.next_day], [false, true, 0, addDays(today, 1)])
  assert.equal((await task(parent.id)).due_date.slice(0, 10), addDays(today, 1))
  await patch(`/daily/${parent.id}/rule`, { on: today })
  assert.equal((await task(parent.id)).due_date.slice(0, 10), today)
  ok('a day off moves the task to the next day')

  const other = (weekdayOf(today) + 3) % 7
  await patch(`/daily/${b}/rule`, { weekdays: [other] })
  await patch(`/tasks/${b}`, { title: 'B2', recurrence: 'single' }) // what the task form sends
  l = await list()
  assert.deepEqual([l.total, l.items[1].title, l.items[1].weekdays, l.items[1].today], [3, 'B2', [other], false])
  await patch(`/daily/${b}/rule`, { weekdays: [0, 1, 2, 3, 4, 5, 6] })
  assert.deepEqual((await list()).items[1].weekdays, [])
  ok('items can be limited to weekdays, and the task form keeps them')

  await post(`/daily/${parent.id}/order`, { ids: [d, c, b, a] })
  assert.deepEqual((await list()).items.map((i) => i.id), [d, c, b, a])
  ok('reordering')

  const snap = await mcp('get_today', {})
  assert.equal(snap.daily[0].items.length, 4)
  await patch(`/daily/${c}/rule`, { weekdays: [weekdayOf(today)] })
  assert.ok((await mcp('complete_task', { id: c })).ok)
  assert.ok((await mcp('complete_task', { title: 'B2' })).ok)
  assert.equal((await list()).done, 2)
  assert.equal((await mcp('list_tasks', { filter: 'overdue' })).tasks.some((t) => t.id === parent.id), false)
  await mcp('update_task', { id: parent.id, skip_dates: [today] })
  assert.equal((await list()).off, true)
  await mcp('update_task', { id: parent.id, skip_dates: [] })
  await mcp('update_task', { id: parent.id, status: 'done' })
  assert.equal((await list()).done, 4)
  const made = await mcp('create_task', { title: 'Evening', is_daily: true, subtasks: ['Read'] })
  assert.equal((await get('/daily')).lists.length, 2)
  await call('DELETE', `/tasks/${made.id}`)
  ok('MCP tools tick items, set days off and make lists')

  await patch(`/daily/${parent.id}/rule`, { until: yesterday })
  l = await list()
  assert.deepEqual([l.on, l.next_day, (await task(parent.id)).status], [false, null, 'done'])
  await patch(`/daily/${parent.id}/rule`, { until: null })
  assert.equal((await list()).on, true)
  ok('an ended list leaves the tasks view and can carry on')

  await call('DELETE', `/tasks/${d}`)
  assert.equal((await get('/daily')).days.at(-1).total, 4)
  const solo = await post('/tasks', { title: 'Vitamins', is_daily: 1 })
  await get('/tasks')
  await patch(`/tasks/${solo.id}`, { status: 'done' })
  await rewind(1)
  day = await get('/daily')
  assert.equal(day.lists.find((x) => x.id === solo.id).done, 0)
  assert.equal(day.days.at(-1).items.find((i) => i.id === solo.id).done, true)
  ok('history survives deleting an item, and a task with no checklist works alone')

  // Switching off and on again starts from today, not from when it was switched off.
  await patch(`/tasks/${solo.id}`, { is_daily: 0 })
  await db.prepare('UPDATE tasks SET daily_day = ? WHERE id = ?').run(addDays(today, -9), solo.id)
  await patch(`/tasks/${solo.id}`, { is_daily: 1 })
  assert.equal((await get('/daily')).days.at(-5).items.some((i) => i.id === solo.id), false)
  ok('switching Daily back on has nothing to catch up')

  assert.equal((await call('PATCH', '/daily/nope/rule', { expectFail: true })).error.code, 'NOT_FOUND')
  assert.equal((await call('PATCH', `/daily/${a}/rule`, { weekdays: [9], expectFail: true })).error.code, 'VALIDATION')
  ok('bad input is refused')
  console.log(`\n  ${n} passed`)
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  server.close()
  wipe()
  process.exit()
}

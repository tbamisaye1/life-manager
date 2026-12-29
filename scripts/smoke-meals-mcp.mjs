#!/usr/bin/env node
/** Smoke tests for the meal MCP tools, on a throwaway local database. Run: npm run smoke:meals-mcp */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'

process.env.DATABASE_URL = ''
process.env.APP_PIN = '246810'
process.env.MCP_TOKEN = ''
process.env.LM_DB_SLOT = 'meals-mcp-test'
rmSync(new URL('../server/db/life-manager-slot-meals-mcp-test.pglite', import.meta.url), { recursive: true, force: true })

const { app } = await import('../server/app.js')
const server = app.listen(0)
async function rpc(method, params) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer 246810' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const t = await res.text()
  return JSON.parse(t.slice(t.indexOf('{')))
}
async function tool(name, args = {}) {
  const r = await rpc('tools/call', { name, arguments: args })
  assert.ok(r.result && !r.result.isError, `${name}: ${JSON.stringify(r)}`)
  return JSON.parse(r.result.content[0].text)
}
const ok = async (name, args) => { const r = await tool(name, args); assert.ok(r.ok, `${name}: ${JSON.stringify(r)}`); return r }
const refused = async (name, args, re) => { const r = await tool(name, args); assert.equal(r.ok, false); assert.match(r.message, re); return r }
const meal = (day, slot) => day.meals.find((m) => m.slot === slot)
const item = (m, id) => m.items.find((i) => i.food_id === id)

try {
  const { tools } = (await rpc('tools/list', {})).result
  assert.equal(new Set(tools.map((t) => t.name)).size, tools.length)

  // A far-off Monday: planned from the weekly template.
  const date = '2099-01-05'
  const get = async (d = date) => (await tool('get_meals', { date: d })).days[0]
  assert.equal((await tool('get_meals', { date, days: 7 })).days.length, 7)
  await ok('set_weekly_meal', { weekday: 1, slot: 'breakfast', recipe: 'b1' })
  const before = await get()
  assert.equal(item(meal(before, 'breakfast'), 'oats').qty, 80)

  // Resize, remove, swap and add on one date; the recipe and other weeks don't move.
  let b = meal((await ok('update_meal', { date, slot: 'breakfast', changes: [{ item: 'oats', qty: 100 }, { item: 'chia', qty: 0 }] })).day, 'breakfast')
  assert.equal(item(b, 'oats').qty, 100)
  assert.ok(!item(b, 'chia') && item(b, 'milk'))
  b = meal((await ok('update_meal', { date, slot: 'breakfast', add_items: [{ name: 'Test bar', qty: 2, kcal: 300, protein: 20 }] })).day, 'breakfast')
  const bar = b.items.find((i) => i.name === 'Test bar')
  assert.equal(bar.qty, 2)
  const withBar = b.planned.kcal
  b = meal((await ok('update_meal', { date, slot: 'breakfast', changes: [{ item: 'Test bar', qty: 0 }] })).day, 'breakfast')
  assert.equal(withBar - b.planned.kcal, 300)
  await refused('update_meal', { date, slot: 'breakfast', changes: [{ item: 'egg', swap_for: 'oats' }] }, /give a qty/)
  b = meal((await ok('update_meal', { date, slot: 'breakfast', changes: [{ item: 'egg', swap_for: 'chia', qty: 15 }] })).day, 'breakfast')
  assert.ok(!item(b, 'egg') && item(b, 'chia').qty === 15)
  assert.equal(item(meal(await get('2099-01-12'), 'breakfast'), 'oats').qty, 80)
  assert.equal((await tool('list_recipes', { recipe: 'b1' })).items.find((i) => i.food_id === 'oats').qty, 80)
  await ok('update_meal', { date, slot: 'breakfast', reset: true })
  assert.deepEqual(meal(await get(), 'breakfast'), meal(before, 'breakfast'))

  // Skip and bring back; bad calls change nothing.
  assert.equal(meal((await ok('update_meal', { date, slot: 'lunch', skip: true })).day, 'lunch').status, 'skipped')
  assert.equal(meal((await ok('update_meal', { date, slot: 'lunch', skip: false })).day, 'lunch').status, 'planned')
  await refused('update_meal', { date, slot: 'lunch' }, /exactly one/)
  await refused('update_meal', { date, slot: 'lunch', recipe: 'no such dish' }, /No recipe/)
  assert.ok((await refused('update_meal', { date, slot: 'lunch', recipe: 'a' }, /More than one/)).matches.length > 1)

  // Foods and recipes, then plan and copy them.
  const { food } = await ok('create_food', { name: 'Test tofu', unit: 'g', ref_qty: 100, kcal: 150, protein: 15 })
  const { recipe } = await ok('create_recipe', { name: 'Test tofu bowl', meals: ['dinner'], items: [{ food: 'Test tofu', qty: 200 }], steps: ['Fry it'] })
  assert.equal(recipe.kcal, 300)
  assert.equal(meal((await ok('update_meal', { date, slot: 'dinner', recipe: 'tofu bowl' })).day, 'dinner').name, 'Test tofu bowl')
  assert.equal(meal((await ok('copy_meal', { from_date: date, from_slot: 'dinner', to_date: '2099-01-06', to_slot: 'dinner' })).day, 'dinner').recipe_id, recipe.id)
  const edited = await ok('update_recipe', { recipe: recipe.id, changes: [{ item: 'tofu', qty: 300 }], new_name: 'Test big bowl' })
  assert.deepEqual([edited.recipe.name, edited.recipe.kcal, edited.recipe.steps[0]], ['Test big bowl', 450, 'Fry it'])
  assert.equal(meal(await get(), 'dinner').planned.kcal, 450)

  // Partly eaten, then the rest; corrections and undo restore the plan.
  let d = (await ok('log_meal', { date, slot: 'dinner', items: [{ food: food.id, qty: 100 }], finished: false })).day
  assert.equal(meal(d, 'dinner').status, 'partial')
  await refused('update_meal', { date, slot: 'dinner', skip: true }, /already logged/)
  d = (await ok('log_meal', { date, slot: 'dinner' })).day
  assert.deepEqual([meal(d, 'dinner').status, d.totals.eaten.kcal], ['eaten', 450])
  const [first, second] = meal(d, 'dinner').logged
  d = (await ok('update_meal_log', { log_id: first.log_id, changes: [{ item: 'tofu', qty: 50 }] })).day
  assert.equal(d.totals.eaten.kcal, 375)
  // Correcting nutrition later must not rewrite what was eaten.
  await ok('update_food', { food: food.id, kcal: 999 })
  assert.equal((await get()).totals.eaten.kcal, 375)
  await ok('delete_meal_log', { log_id: first.log_id })
  await ok('delete_meal_log', { log_id: second.log_id })
  assert.equal(meal(await get(), 'dinner').status, 'planned')
  await refused('delete_meal_log', { log_id: 'nope' }, /No log entry/)

  d = (await ok('log_meal', { date, slot: 'extra', name: 'Snack', items: [{ food: 'Test tofu', qty: 10 }] })).day
  assert.equal(d.extras[0].name, 'Snack')
  await ok('update_recipe', { recipe: recipe.id, archived: true })
  assert.equal((await tool('list_recipes', { query: 'big bowl' })).count, 0)
  assert.equal((await tool('list_foods', { query: 'tofu' })).foods[0].id, food.id)
  console.log('✓ meals MCP smoke passed')
} catch (err) {
  console.error(err)
  process.exitCode = 1
} finally {
  server.close()
  process.exit()
}

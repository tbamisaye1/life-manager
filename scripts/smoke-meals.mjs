#!/usr/bin/env node
/**
 * Meals: nutrition, logging, planning and shopping sync, in-process on a
 * throwaway local database. Run: npm run smoke:meals
 */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'

process.env.DATABASE_URL = ''
process.env.APP_PIN = ''
process.env.LM_DB_SLOT = 'meals-test'
rmSync(new URL('../server/db/life-manager-slot-meals-test.pglite', import.meta.url), { recursive: true, force: true })

const { app } = await import('../server/app.js')
const { roundHalfUp } = await import('../server/lib/mealMath.js')
const server = app.listen(0)
const base = `http://127.0.0.1:${server.address().port}/api`

async function raw(method, path, body) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
async function api(method, path, body) {
  const r = await raw(method, path, body)
  assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${JSON.stringify(r.body)}`)
  return r.body
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg || ''} expected ${b}, got ${a}`)
const MON = '2027-01-04'
const TUE = '2027-01-05'
const day = (d = MON) => api('GET', `/meals/day?date=${d}&today=${MON}`)
const slot = (d, k) => d.slots.find((s) => s.slot === k)
const log = (body) => api('POST', '/meals/log', { date: MON, ...body })
const chicken = (items, qty) => items.map(({ key, food_id, qty: q }) => ({ key, food_id, qty: food_id === 'chicken' ? qty : q }))

try {
  // Rounding: halves go up, even when floats fall just short.
  assert.deepEqual([roundHalfUp(759.5), roundHalfUp(2676.5), roundHalfUp(28.549999999999997, 1)], [760, 2677, 28.6])

  // Every recipe matches its heading.
  let lib = await api('GET', `/meals/library?today=${MON}`)
  const total = (items) => items.reduce((a, i) => [a[0] + (i.qty / i.ref_qty) * i.kcal, a[1] + (i.qty / i.ref_qty) * i.protein], [0, 0])
  const shown = (items) => { const [k, p] = total(items); return [roundHalfUp(k), roundHalfUp(p, 1)] }
  const HEADINGS = {
    'Banana and chia oats with a boiled egg': [655, 29.4], 'Omelette bagel': [649, 38.4], 'Pepper chicken and rice': [760, 60.5],
    'Nigerian white beans and rice bowl': [800, 55.7], 'Chicken, sweet potato and corn': [723, 57.9], 'Chicken and white bean bowl': [785, 55.6],
    'Lemon and garlic salmon': [810, 45.4], 'Spicy air-fried wings': [827, 43.2], 'Loaded tuna and egg sweet potato': [708, 45.0],
    'Chicken and egg fried rice with beans': [789, 47.3], 'Tuna and egg wrap': [765, 50.2], 'Paprika chicken and corn': [723, 57.9],
    'Pepper omelette with beans and rice': [811, 53.8], 'Apple and peanuts': [215, 5.5], 'Orange and milk': [237, 13.8], 'Grapes and milk': [279, 13.7],
  }
  for (const [name, want] of Object.entries(HEADINGS)) assert.deepEqual(shown(lib.recipes.find((r) => r.name === name).items), want, name)

  // Default week: averages and the ingredient cross-check.
  const week = await api('GET', `/meals/week?start=${MON}`)
  const avg = (k) => week.days.reduce((a, d) => a + d.totals.planned[k], 0) / 7
  assert.deepEqual([roundHalfUp(avg('kcal')), roundHalfUp(avg('protein'), 1)], [2662, 159.1])
  let shop = await api('GET', `/meals/shopping?week=${MON}`)
  const NEEDED = {
    chicken: 1100, wings: 120, salmon: 140, tuna: 200, egg: 11, 'egg-whites': 500, milk: 4200, oats: 320, chia: 40, bagel: 3, wrap: 1, rice: 1000,
    'white-beans': 750, 'sweet-potato': 2200, 'peas-corn': 1500, cob: 4, carrots: 1400, banana: 7, apple: 7, orange: 4, grapes: 450, peanuts: 140, oil: 155,
  }
  assert.deepEqual(Object.fromEntries(shop.rows.map((r) => [r.food_id, roundHalfUp(r.needed, 6)]).sort()), Object.fromEntries(Object.entries(NEEDED).sort()))
  assert.match(shop.rows.find((r) => r.food_id === 'chicken').parts[0].label, /^about 1\.[56] kg raw/)

  // Monday, then breakfast.
  let d = await day()
  near(d.totals.eaten.kcal, 0)
  near(d.totals.planned.kcal, 2676.5)
  near(d.totals.planned.protein, 154.6)
  d = await log({ slot: 'breakfast', request_id: 'r1' })
  near(d.totals.eaten.kcal, 654.6)
  near(d.totals.eaten.protein, 29.4)
  near(d.targets.kcal - d.totals.eaten.kcal, 2005.4)
  near(d.targets.protein - d.totals.eaten.protein, 130.6)
  near(d.totals.forecast.kcal, 2676.5)
  // Retries, repeat taps and simultaneous taps never double it.
  await log({ slot: 'breakfast', request_id: 'r1' })
  await log({ slot: 'breakfast', request_id: 'r2' })
  d = await day()
  assert.equal(slot(d, 'breakfast').logs.length, 1)
  await Promise.all(['a', 'b', 'c'].map((r) => log({ slot: 'snack1', request_id: r })))
  d = await day()
  assert.equal(slot(d, 'snack1').logs.length, 1)
  assert.equal(slot(d, 'snack1').status, 'eaten')
  // Undo puts everything back, twice over.
  const snackLog = slot(d, 'snack1').logs[0].id
  await api('DELETE', `/meals/log/${encodeURIComponent(snackLog)}`)
  await api('DELETE', `/meals/log/${encodeURIComponent(snackLog)}`)
  d = await day()
  assert.equal(slot(d, 'snack1').status, 'planned')
  assert.equal(slot(d, 'snack1').changed, false)
  near(d.totals.eaten.kcal, 654.6)

  // Lunch chicken 150 → 200 g: only the chicken moves, and it counts once.
  const lunch = slot(d, 'lunch')
  assert.deepEqual(shown(lunch.items), [760, 60.5])
  d = await api('PATCH', `/meals/plan/${MON}/lunch`, { items: chicken(lunch.items, 200) })
  assert.deepEqual(shown(slot(d, 'lunch').items), [842, 76.0])
  d = await log({ slot: 'lunch', request_id: 'l' })
  near(d.totals.eaten.kcal, 654.6 + 842)
  assert.equal((await raw('PATCH', `/meals/plan/${MON}/lunch`, { recipe_id: 'l2' })).status, 409)
  // The saved recipe is untouched, and a serving can be reset.
  lib = await api('GET', '/meals/library')
  assert.equal(lib.recipes.find((r) => r.id === 'l1').items[0].qty, 150)
  d = await api('DELETE', `/meals/log/${encodeURIComponent(slot(d, 'lunch').logs[0].id)}`)
  assert.equal(slot(d, 'lunch').items[0].qty, 200) // undo keeps the portion you chose
  d = await api('DELETE', `/meals/plan/${MON}/lunch`)
  assert.equal(slot(d, 'lunch').items[0].qty, 150)

  // Ate half the chicken, keep the rest, then finish: total is exactly one lunch.
  const all = slot(d, 'lunch')
  d = await log({ slot: 'lunch', request_id: 'p1', items: chicken(all.items, 75), close: false })
  assert.equal(slot(d, 'lunch').status, 'partial')
  assert.deepEqual(slot(d, 'lunch').remaining.map((i) => [i.food_id, i.qty]), [['chicken', 75]])
  near(d.totals.forecast.kcal, 2676.5)
  d = await log({ slot: 'lunch', request_id: 'p2' })
  assert.equal(slot(d, 'lunch').status, 'eaten')
  near(slot(d, 'lunch').eaten.kcal, 759.5)
  for (const l of slot(d, 'lunch').logs) d = await api('DELETE', `/meals/log/${encodeURIComponent(l.id)}`)
  // Same again, but close the meal: the rest leaves the forecast.
  d = await log({ slot: 'lunch', request_id: 'p3', items: chicken(all.items, 75) })
  assert.equal(slot(d, 'lunch').status, 'eaten')
  near(d.totals.forecast.kcal, 2676.5 - 123.75)
  // Correct a logged amount in place.
  d = await api('PATCH', `/meals/log/${encodeURIComponent(slot(d, 'lunch').logs[0].id)}`, { items: chicken(slot(d, 'lunch').logs[0].items, 150) })
  near(slot(d, 'lunch').eaten.kcal, 759.5)
  // A side that was removed doesn't come back as leftovers.
  d = await api('DELETE', `/meals/log/${encodeURIComponent(slot(d, 'lunch').logs[0].id)}`)
  d = await log({ slot: 'lunch', request_id: 'p4', items: chicken(all.items, 75).filter((i) => i.food_id !== 'rice'), drop: ['rice'], close: false })
  assert.deepEqual(slot(d, 'lunch').remaining.map((i) => i.food_id), ['chicken'])
  d = await api('DELETE', `/meals/log/${encodeURIComponent(slot(d, 'lunch').logs[0].id)}`)
  near(d.totals.forecast.kcal, 2676.5)

  // Snack halves log separately; skip and unskip; extras add on top.
  const snack = slot(d, 'snack2')
  const part = (id) => snack.items.filter((i) => i.food_id === id).map(({ key, food_id, qty }) => ({ key, food_id, qty }))
  d = await log({ slot: 'snack2', request_id: 's1', items: part('milk'), close: false })
  near(d.totals.forecast.kcal, 2676.5)
  d = await log({ slot: 'snack2', request_id: 's2', items: part('orange'), close: false })
  assert.equal(slot(d, 'snack2').status, 'eaten')
  near(slot(d, 'snack2').eaten.kcal, 237)
  d = await api('PATCH', `/meals/plan/${MON}/dinner`, { skipped: true })
  near(d.totals.forecast.kcal, 2676.5 - 810.4)
  d = await api('PATCH', `/meals/plan/${MON}/dinner`, { skipped: false })
  const before = d.totals.eaten.kcal
  d = await log({ slot: 'extra', request_id: 'x1', name: 'Extra apple', items: [{ food_id: 'apple', qty: 1 }] })
  await log({ slot: 'extra', request_id: 'x1', name: 'Extra apple', items: [{ food_id: 'apple', qty: 1 }] })
  near(d.totals.eaten.kcal, before + 95)
  // Unknown stays unknown, and never becomes zero.
  d = await log({ slot: 'extra', request_id: 'x2', name: 'Party plate', items: [{ name: 'Party plate', qty: 1, unit: 'each', kcal: 500, protein: '' }] })
  assert.equal(d.extras.length, 2)
  assert.equal(d.extras[1].items[0].protein, null)
  assert.ok(d.totals.eaten.unknown.includes('protein'))
  assert.ok(!d.totals.eaten.unknown.includes('kcal'))

  // Wings: 200 g served minus 80 g bones.
  const wings = { ...lib.foods.find((f) => f.id === 'wings'), qty: 200 - 80 }
  near((wings.qty / wings.ref_qty) * wings.kcal, 304.8)
  near((wings.qty / wings.ref_qty) * wings.protein, 28.56)

  // Family pot: 80 g oil over six portions is 120 kcal each; by weight it scales too.
  const pot = (await api('POST', '/meals/foods', { name: 'Test pot', pot: { items: [{ food_id: 'oil', qty: 80 }], portions: 6 } }))
  const potFood = pot.library.foods.find((f) => f.id === pot.id)
  assert.equal(potFood.unit, 'each')
  near(potFood.kcal / potFood.ref_qty, 120)
  near(potFood.kcal / potFood.ref_qty - 90, 30)
  near(potFood.oil / potFood.ref_qty, 80 / 6)
  const byWeight = await api('POST', '/meals/foods', { name: 'Weighed pot', pot: { items: [{ food_id: 'dry-rice', qty: 500 }, { food_id: 'oil', qty: 80 }], cooked_weight: 1500 } })
  const w = byWeight.library.foods.find((f) => f.id === byWeight.id)
  near((250 / w.ref_qty) * w.kcal, (1800 + 720) / 6)
  // A new label for the rice flows into the pot.
  await api('PATCH', '/meals/foods/dry-rice', { kcal: 350, source: 'label' })
  lib = await api('GET', '/meals/library')
  near(lib.foods.find((f) => f.id === byWeight.id).kcal, 1750 + 720)

  // Bad input is refused, decimals are fine, units can't silently change.
  for (const qty of [-5, 'abc', '', null]) assert.equal((await raw('PATCH', `/meals/plan/${TUE}/lunch`, { items: [{ food_id: 'rice', qty }] })).status, 400, String(qty))
  assert.equal((await raw('PATCH', '/meals/foods/egg-whites', { unit: 'ml' })).status, 409)
  assert.equal((await raw('PATCH', '/meals/foods/milk', { kcal: -1 })).status, 400)
  assert.equal((await raw('GET', '/meals/day?date=nope')).status, 400)
  d = await api('PATCH', `/meals/plan/${TUE}/lunch`, { items: [{ food_id: 'rice', qty: 62.5 }] })
  near(slot(d, 'lunch').planned.kcal, 81.25)
  await api('DELETE', `/meals/plan/${TUE}/lunch`)

  // Changing a recipe or label later never rewrites what was eaten.
  d = await log({ slot: 'dinner', request_id: 'd1' })
  const eaten = d.totals.eaten.kcal
  await api('PATCH', '/meals/recipes/d1', { items: [{ food_id: 'salmon', qty: 500 }] })
  await api('PATCH', '/meals/foods/salmon', { kcal: 999 })
  near((await day()).totals.eaten.kcal, eaten)
  await api('PATCH', '/meals/foods/salmon', { kcal: 206 })
  // Shared ingredient list: editing one dish edits its twin; versions stay separate.
  const twin = await api('PATCH', '/meals/recipes/d6', { items: [{ food_id: 'chicken', qty: 160 }] })
  assert.equal(twin.library.recipes.find((r) => r.id === 'l3').items[0].qty, 160)
  const half = await api('PATCH', '/meals/recipes/d1', { variant_id: 'half', items: [{ food_id: 'salmon', qty: 80 }] })
  const d1 = half.library.recipes.find((r) => r.id === 'd1')
  assert.deepEqual([d1.items[0].qty, d1.variants.find((v) => v.id === 'half').items[0].qty], [500, 80])

  // Swapping plans food without eating it; copying skips logged meals.
  d = await api('PATCH', `/meals/plan/${TUE}/dinner`, { recipe_id: 'd5' })
  assert.deepEqual([slot(d, 'dinner').name, d.totals.eaten.kcal], ['Tuna and egg wrap', 0])
  const copied = await api('POST', '/meals/copy-week', { from: MON, to: '2027-01-11' })
  assert.equal(copied.copied, 35)
  assert.equal(slot(await day('2027-01-12'), 'dinner').name, 'Tuna and egg wrap')
  const back = await api('POST', '/meals/copy-week', { from: '2027-01-11', to: MON })
  assert.equal(back.kept.length, 3) // breakfast, second snack and dinner on Monday are logged
  near((await day()).totals.eaten.kcal, eaten)
  await api('POST', '/meals/copy-meal', { from_date: TUE, from_slot: 'dinner', to_date: '2027-01-07', to_slot: 'lunch' })
  assert.equal(slot(await day('2027-01-07'), 'lunch').name, 'Tuna and egg wrap')
  await api('POST', '/meals/template/from-week', { from: MON })
  assert.equal(slot(await day('2027-02-02'), 'dinner').name, 'Tuna and egg wrap')

  // Shopping: partial stock, pantry merge, sync twice, tick off, unrelated items untouched.
  const W = '2027-03-01'
  const other = await api('POST', '/tasks', { title: 'Bananas', is_shopping: 1 })
  await api('PATCH', '/meals/foods/rice', { on_hand: 400 })
  shop = await api('GET', `/meals/shopping?week=${W}`)
  const rice = shop.rows.find((r) => r.food_id === 'rice')
  near(rice.to_buy, rice.needed - 400)
  const kids = async () => (await api('GET', '/tasks')).filter((t) => t.parent_id === s1.shopping.task_id)
  const s1 = await api('POST', '/meals/shopping/sync', { week: W })
  assert.deepEqual(s1.already_listed, ['Banana'])
  const first = await kids()
  assert.equal(first.length, s1.added)
  assert.ok(first.some((t) => t.title.startsWith('Frozen peas:')))
  const s2 = await api('POST', '/meals/shopping/sync', { week: W })
  assert.deepEqual([s2.added, s2.updated, s2.removed], [0, 0, 0])
  assert.equal((await kids()).length, first.length)
  // Bought eggs stay bought; needing more reopens the same line for the difference only.
  const eggs = first.find((t) => t.title.startsWith('Whole egg'))
  await api('PATCH', `/tasks/${eggs.id}`, { status: 'done' })
  assert.equal((await api('POST', '/meals/shopping/sync', { week: W })).updated, 0)
  await api('PATCH', `/meals/plan/${W}/lunch`, { items: [{ food_id: 'egg', qty: 2 }] })
  await api('POST', '/meals/shopping/sync', { week: W })
  const after = (await kids()).filter((t) => t.title.startsWith('Whole egg'))
  assert.equal(after.length, 1)
  assert.match(after[0].title, /: 2 eggs/)
  assert.equal(after[0].status, 'todo')
  assert.equal((await api('GET', `/tasks/${other.id}`)).status, 'todo')
  // Eating counted stock uses it up; undo gives it back.
  await api('PATCH', '/meals/foods/rice', { on_hand: 400 })
  d = await log({ date: '2027-03-02', slot: 'lunch', request_id: 'st' })
  const stock = async () => (await api('GET', '/meals/library')).foods.find((f) => f.id === 'rice').on_hand
  assert.equal(await stock(), 250)
  await api('DELETE', `/meals/log/${encodeURIComponent(slot(d, 'lunch').logs[0].id)}`)
  assert.equal(await stock(), 400)

  // Days without logs are "not logged", never zero.
  await api('PATCH', `/meals/checkins/${MON}`, { weight_kg: 70.5, recovery: 4 })
  const hist = await api('GET', '/meals/history?to=2027-01-10')
  const wk = hist.at(-1)
  assert.deepEqual([wk.complete, wk.incomplete, wk.not_logged, wk.kcal, wk.weight_kg], [0, 1, 6, null, 70.5])
  await api('PATCH', `/meals/checkins/${MON}`, { complete: true })
  near((await api('GET', '/meals/history?to=2027-01-10')).at(-1).kcal, eaten)

  // Targets are yours, and setup never runs twice.
  await api('PATCH', '/meals/settings', { kcal: 2500 })
  const { ensureMeals } = await import('../server/lib/mealStore.js')
  await ensureMeals(MON)
  assert.equal((await day()).targets.kcal, 2500)

  console.log('✓ meals smoke passed')
  process.exit(0)
} catch (err) {
  console.error(err)
  process.exit(1)
}

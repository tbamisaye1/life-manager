import { z } from 'zod'
import { db } from '../db/index.js'
import { localDateStr, newId } from '../lib/helpers.js'
import { copyMeal, deleteLog, editLog, getDay, getDays, logExtra, logMeal, planSlot, resetSlot, setTemplateSlot } from '../lib/mealDays.js'
import { addDays, fail, parse } from '../lib/mealStore.js'
import { applyChanges, changesSchema, daySchema, exactlyOne, itemsSchema, mealTool, pickRecipe, showDay, slotSchema, toItems } from './mealToolHelpers.js'

const dateArg = daySchema.optional().describe("YYYY-MM-DD in the user's own time zone; defaults to today")

/** Meals: what's planned, what was eaten, and changes to either. */
export function registerMealTools(server, { jsonResult }) {
  const add = mealTool(server, jsonResult)

  add('get_meals',
    'Show planned and eaten meals (food) with ingredients, kcal and protein for a day, or several days from a date. Use this before changing a meal.',
    { date: dateArg, days: z.number().int().min(1).max(14).optional().describe('default 1; 7 for a week') },
    async ({ date = localDateStr(), days = 1 }) => ({ days: (await getDays(date, addDays(date, days - 1))).days.map(showDay) }))

  add('update_meal',
    'Change ONE planned meal on ONE date. Pass exactly one of: recipe (swap to a saved recipe), items (replace all the ingredients), changes (resize, remove or swap single ingredients), add_items (add to what is there), skip, or reset (back to the weekly plan). Does not mark food as eaten (use log_meal) and does not change the saved recipe (use update_recipe) or other weeks (use set_weekly_meal).',
    {
      date: dateArg, slot: slotSchema,
      recipe: z.string().optional().describe('recipe name or id from list_recipes'),
      variant: z.string().optional().describe('version of that recipe, name or id'),
      items: itemsSchema.optional(), changes: changesSchema.optional(), add_items: itemsSchema.optional(),
      skip: z.boolean().optional().describe('true = skip this meal, false = bring it back'),
      reset: z.boolean().optional(),
    },
    async (args, lib) => {
      const { date = localDateStr(), slot, recipe, variant, items, changes, add_items, skip, reset } = args
      exactlyOne({ ...args, skip: skip === undefined ? undefined : 'given' }, ['recipe', 'items', 'changes', 'add_items', 'skip', 'reset'])
      if (variant && !recipe) throw fail('variant needs a recipe')
      let day
      if (reset) day = await resetSlot(date, slot)
      else if (skip !== undefined) day = await planSlot(date, slot, { skipped: skip })
      else if (recipe) {
        const r = pickRecipe(lib, recipe, variant)
        day = await planSlot(date, slot, { recipe_id: r.recipe.id, variant_id: r.variant_id })
      } else if (items) day = await planSlot(date, slot, { recipe_id: null, items: toItems(items, lib) })
      else {
        const now = (await getDay(date)).slots.find((s) => s.slot === slot).items
        const next = changes ? applyChanges(now, changes, lib) : [...now, ...toItems(add_items, lib)]
        day = await planSlot(date, slot, { items: next, skipped: false })
      }
      return { ok: true, day: showDay(day) }
    })

  add('copy_meal',
    'Copy one planned meal onto another date or slot. Replaces what was planned there, unless it has already been logged.',
    { from_date: daySchema, from_slot: slotSchema, to_date: daySchema, to_slot: slotSchema },
    async (args) => {
      const { copied } = await copyMeal(args)
      if (!copied) throw fail('Nothing is planned in the meal you are copying from')
      return { ok: true, day: showDay(await getDay(args.to_date)) }
    })

  add('set_weekly_meal',
    'Change the repeating weekly plan for one weekday and slot. Affects every week, except dates changed by hand. For one date only, use update_meal.',
    {
      weekday: z.number().int().min(0).max(6).describe('0=Sun..6=Sat'), slot: slotSchema,
      recipe: z.string().describe('recipe name or id; empty string leaves the slot empty'), variant: z.string().optional(),
    },
    async ({ weekday, slot, recipe, variant }, lib) => {
      const r = recipe.trim() ? pickRecipe(lib, recipe, variant) : null
      await setTemplateSlot({ weekday, slot, recipe_id: r?.recipe.id, variant_id: r?.variant_id })
      return { ok: true, weekday, slot, recipe: r?.recipe.name || null, variant_id: r?.variant_id || undefined }
    })

  add('log_meal',
    'Record food as EATEN. With just a slot it logs everything still planned there. Use items for exactly what was eaten, or changes for "as planned but...". slot "extra" (needs items) is food outside the plan.',
    {
      date: dateArg, slot: z.union([slotSchema, z.literal('extra')]),
      items: itemsSchema.optional(), changes: changesSchema.optional(),
      finished: z.boolean().optional().describe('default true; false keeps the uneaten part planned for later'),
      name: z.string().optional().describe('label for an extra'),
    },
    async ({ date = localDateStr(), slot, items, changes, finished = true, name }, lib) => {
      if (items && changes) throw fail('Pass items or changes, not both')
      if (slot === 'extra') {
        if (!items) throw fail('An extra needs items')
        return { ok: true, day: showDay(await logExtra({ request_id: newId(), date, name, items: toItems(items, lib) })) }
      }
      const { remaining } = (await getDay(date)).slots.find((s) => s.slot === slot)
      const eaten = changes ? applyChanges(remaining, changes, lib) : items && toItems(items, lib, remaining)
      return { ok: true, day: showDay(await logMeal({ request_id: newId(), date, slot, items: eaten, close: finished })) }
    })

  add('update_meal_log',
    'Correct something already logged as eaten. Get log_id from get_meals. Pass items (replaces the list) or changes.',
    { log_id: z.string(), items: itemsSchema.optional(), changes: changesSchema.optional() },
    async (args, lib) => {
      exactlyOne(args, ['items', 'changes'])
      const row = await db.prepare('SELECT items FROM meal_logs WHERE id = ?').get(args.log_id)
      const logged = parse(row?.items, [])
      if (!row) throw fail('No log entry with that id', 404, 'NOT_FOUND')
      const items = args.changes ? applyChanges(logged, args.changes, lib) : toItems(args.items, lib, logged)
      return { ok: true, day: showDay(await editLog(args.log_id, { items })) }
    })

  add('delete_meal_log',
    'Undo a log entry, so the food no longer counts as eaten and the meal goes back to planned. Get log_id from get_meals.',
    { log_id: z.string() },
    async ({ log_id }) => {
      const day = await deleteLog(log_id)
      if (!day) throw fail('No log entry with that id', 404, 'NOT_FOUND')
      return { ok: true, day: showDay(day) }
    })
}

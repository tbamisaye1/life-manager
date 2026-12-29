import { z } from 'zod'
import { createFood, createRecipe, updateFood, updateRecipe } from '../lib/mealCatalog.js'
import { fail, loadLibrary, recipeItems, resolveItem } from '../lib/mealStore.js'
import { applyChanges, changesSchema, itemsSchema, mealTool, pick, pickRecipe, showRecipe, toItems } from './mealToolHelpers.js'

const mealType = z.enum(['breakfast', 'lunch', 'dinner', 'snack'])
const nutrient = z.number().min(0).nullable().optional()
const recipeFields = {
  meals: z.array(mealType).min(1).optional().describe('when it is eaten'),
  steps: z.array(z.string()).optional().describe('replaces all the steps'),
  prep_min: z.number().min(0).optional(), cook_min: z.number().min(0).optional(), notes: z.string().optional(),
}
const foodFields = {
  state: z.string().optional().describe('e.g. raw, cooked, dry'),
  ref_qty: z.number().positive().optional().describe('the amount the nutrition numbers are for, e.g. 100'),
  kcal: nutrient, protein: nutrient, carbs: nutrient, fat: nutrient, fibre: nutrient,
  source: z.enum(['label', 'estimate']).optional().describe('label only if the numbers were read off the packet'),
  notes: z.string().optional(),
}
const showFood = (f) => ({
  id: f.id, name: f.name, state: f.state || undefined, unit: f.unit_label || f.unit, nutrition_per: f.ref_qty,
  kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fibre: f.fibre, source: f.source, family_pot: f.pot ? true : undefined, archived: f.archived ? true : undefined,
})
const matches = (query) => {
  const words = (query || '').toLowerCase().split(/\s+/).filter(Boolean)
  return (x) => !x.archived && words.every((w) => x.name.toLowerCase().includes(w))
}
const recipePatch = ({ name, meals, steps, prep_min, cook_min, notes }) =>
  Object.fromEntries(Object.entries({ name, slots: meals, steps, prep_min, cook_min, notes }).filter(([, v]) => v !== undefined))

/** The saved recipes and foods that meals are built from. */
export function registerMealLibraryTools(server, { jsonResult }) {
  const add = mealTool(server, jsonResult)

  add('list_recipes',
    'List saved recipes with kcal and protein. Pass recipe for one in full: ingredients, steps and versions.',
    { query: z.string().optional(), meal: mealType.optional(), recipe: z.string().optional().describe('name or id') },
    async ({ query, meal, recipe }, lib) => {
      if (recipe) return showRecipe(pickRecipe(lib, recipe).recipe, lib, true)
      const recipes = [...lib.recipes.values()].filter(matches(query)).filter((r) => !meal || r.slots.includes(meal))
      return { count: recipes.length, recipes: recipes.map((r) => showRecipe(r, lib)) }
    })

  add('create_recipe',
    'Save a new recipe. Ingredients must be saved foods where possible (list_foods, create_food). To eat it, follow with update_meal or set_weekly_meal.',
    { name: z.string(), items: itemsSchema, ...recipeFields, meals: z.array(mealType).min(1) },
    async (args, lib) => {
      const { id } = await createRecipe({ ...recipePatch(args), items: toItems(args.items, lib) })
      const next = await loadLibrary()
      return { ok: true, recipe: showRecipe(next.recipes.get(id), next, true) }
    })

  add('update_recipe',
    'Edit a saved recipe. Affects every planned day that uses it; for one day only, use update_meal. Pass items to replace the ingredients or changes for small edits. archived: true hides it (recipes are never deleted).',
    {
      recipe: z.string().describe('name or id'), variant: z.string().optional().describe('edit the ingredients or steps of this version only'),
      new_name: z.string().optional(), items: itemsSchema.optional(), changes: changesSchema.optional(), ...recipeFields, archived: z.boolean().optional(),
    },
    async (args, lib) => {
      if (args.items && args.changes) throw fail('Pass items or changes, not both')
      const { recipe, variant_id } = pickRecipe(lib, args.recipe, args.variant)
      const patch = recipePatch({ ...args, name: args.new_name })
      if (args.archived !== undefined) patch.archived = args.archived
      if (args.items) patch.items = toItems(args.items, lib)
      if (args.changes) patch.items = applyChanges(recipeItems(recipe, variant_id).map((i) => resolveItem(i, lib.foods)), args.changes, lib)
      if (!Object.keys(patch).length) throw fail('Nothing to update')
      if (patch.items && variant_id && recipe.shares_with) throw fail('This recipe shares its ingredients with another one, so edit that version in the app')
      await updateRecipe(recipe.id, { ...patch, ...(variant_id ? { variant_id } : {}) })
      const next = await loadLibrary()
      const base = recipe.shares_with || recipe.id
      const shared = patch.items && !variant_id
        ? [...next.recipes.values()].filter((r) => r.id !== recipe.id && (r.id === base || r.shares_with === base)).map((r) => r.name) : []
      return { ok: true, recipe: showRecipe(next.recipes.get(recipe.id), next, true), also_changed: shared.length ? shared : undefined }
    })

  add('list_foods',
    'Search saved foods (ingredients) with their unit and nutrition.',
    { query: z.string().optional(), limit: z.number().int().min(1).max(200).optional().describe('default 50') },
    async ({ query, limit = 50 }, lib) => {
      const foods = [...lib.foods.values()].filter(matches(query))
      return { total: foods.length, foods: foods.slice(0, limit).map(showFood) }
    })

  add('create_food',
    'Save a new food (ingredient) so meals and recipes can use it. Nutrition numbers are per ref_qty of the unit. Leave out anything unknown rather than guessing zero.',
    { name: z.string(), unit: z.enum(['g', 'ml', 'each']), ...foodFields, ref_qty: z.number().positive().describe('the amount the nutrition numbers are for, e.g. 100') },
    async (args) => {
      const { id } = await createFood(args)
      return { ok: true, food: showFood((await loadLibrary()).foods.get(id)) }
    })

  add('update_food',
    'Correct a saved food, e.g. its nutrition. Affects every planned meal and recipe that uses it, but not food already logged. archived: true hides it.',
    { food: z.string().describe('name or id'), new_name: z.string().optional(), ...foodFields, archived: z.boolean().optional() },
    async ({ food, new_name, ...patch }, lib) => {
      const { id } = pick([...lib.foods.values()], food, 'food')
      if (new_name !== undefined) patch.name = new_name
      if (!Object.keys(patch).length) throw fail('Nothing to update')
      await updateFood(id, patch)
      return { ok: true, food: showFood((await loadLibrary()).foods.get(id)) }
    })
}

import { Router } from 'express'
import { localDateStr } from '../lib/helpers.js'
import { addDays, ensureMeals, getLibrary, requireDate } from '../lib/mealStore.js'
import { copyMeal, copyWeek, deleteLog, editLog, getDay, getDays, getHistory, logExtra, logMeal, planSlot, resetSlot, saveCheckin, setTemplateSlot, templateFromWeek } from '../lib/mealDays.js'
import { createFood, createRecipe, updateFood, updateRecipe, updateSettings } from '../lib/mealCatalog.js'
import { getShopping, syncShopping } from '../lib/mealShopping.js'

const router = Router()

// Clients send their own calendar date: the server may be in another time zone.
router.use(async (req, _res, next) => {
  const today = String(req.query.today || req.query.date || localDateStr())
  await ensureMeals(requireDate(today))
  next()
})

router.get('/day', async (req, res) => res.json(await getDay(req.query.date)))
router.get('/week', async (req, res) => {
  const start = requireDate(req.query.start)
  res.json({ start, days: (await getDays(start, addDays(start, 6))).days })
})
router.get('/library', async (_req, res) => res.json(await getLibrary()))
router.get('/history', async (req, res) => res.json(await getHistory(req.query.to)))

router.patch('/plan/:date/:slot', async (req, res) => res.json(await planSlot(req.params.date, req.params.slot, req.body)))
router.delete('/plan/:date/:slot', async (req, res) => res.json(await resetSlot(req.params.date, req.params.slot)))
router.post('/copy-meal', async (req, res) => res.json(await copyMeal(req.body)))
router.post('/copy-week', async (req, res) => res.json(await copyWeek(req.body)))
router.patch('/template', async (req, res) => { await setTemplateSlot(req.body); res.json({ ok: true }) })
router.post('/template/from-week', async (req, res) => { await templateFromWeek(req.body.from); res.json({ ok: true }) })

router.post('/log', async (req, res) => res.json(await (req.body.slot === 'extra' ? logExtra : logMeal)(req.body)))
router.patch('/log/:id', async (req, res) => res.json(await editLog(req.params.id, req.body)))
router.delete('/log/:id', async (req, res) => res.json(await deleteLog(req.params.id)))

router.post('/foods', async (req, res) => res.status(201).json(await createFood(req.body)))
router.patch('/foods/:id', async (req, res) => res.json(await updateFood(req.params.id, req.body)))
router.post('/recipes', async (req, res) => res.status(201).json(await createRecipe(req.body)))
router.patch('/recipes/:id', async (req, res) => res.json(await updateRecipe(req.params.id, req.body)))
router.patch('/settings', async (req, res) => res.json(await updateSettings(req.body)))
router.patch('/checkins/:date', async (req, res) => res.json(await saveCheckin(req.params.date, req.body)))

router.get('/shopping', async (req, res) => res.json(await getShopping(req.query.week, req.query.from)))
router.post('/shopping/sync', async (req, res) => res.json(await syncShopping(req.body.week, req.body.from)))

export default router

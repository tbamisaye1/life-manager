import { Router } from 'express'
import { getDaily, reorderDaily, setDailyLog, setDailyRule } from '../lib/daily.js'

// Adding, renaming, ticking and deleting go through /api/tasks like any other task.
const router = Router()

router.get('/', async (_req, res) => res.json(await getDaily()))
router.post('/log', async (req, res) => res.json(await setDailyLog(req.body)))
router.post('/:id/order', async (req, res) => res.json(await reorderDaily(req.params.id, req.body.ids)))
router.patch('/:id/rule', async (req, res) => res.json(await setDailyRule(req.params.id, req.body)))

export default router

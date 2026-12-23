import { Router } from 'express'
import { db } from '../db/index.js'
import { httpError } from '../lib/http.js'
import { addReading, updateReading } from '../lib/reading.js'

const router = Router()

// shortcut: newest 1000 rows with no paging, add paging if the pile ever gets there.
router.get('/', async (req, res) => {
  res.json(await db.prepare('SELECT * FROM reading_items ORDER BY (read_at IS NOT NULL), date DESC, created_at LIMIT 1000').all())
})

router.post('/', async (req, res) => {
  if (!Array.isArray(req.body.items)) return res.status(400).json(httpError('items must be a list', 'VALIDATION'))
  res.status(201).json(await addReading(req.body.items, req.body.date))
})

router.patch('/:id', async (req, res) => {
  const row = await updateReading(req.params.id, req.body)
  if (!row) return res.status(404).json(httpError('Not found', 'NOT_FOUND'))
  res.json(row)
})

router.delete('/:id', async (req, res) => {
  await db.prepare('DELETE FROM reading_items WHERE id = ?').run(req.params.id)
  res.json({ ok: true })
})

export default router

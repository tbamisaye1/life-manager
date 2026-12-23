import { db } from '../db/index.js'
import { newId, now, localDateStr } from './helpers.js'

const isHttpUrl = (v) => {
  try { return /^https?:$/.test(new URL(v).protocol) } catch { return false }
}
const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)

/**
 * Add a day's reading. Links already on the list are skipped, so a brief that
 * runs twice is harmless. One bad item never blocks the others.
 */
export async function addReading(items, date) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : localDateStr()
  const added = []
  const skipped = []
  const invalid = []
  for (const item of items) {
    const title = text(item?.title)
    const url = text(item?.url)
    if (!title || !isHttpUrl(url)) {
      invalid.push({ title, url, problem: 'needs a title and an http(s) url' })
      continue
    }
    const minutes = Math.round(Number(item.minutes))
    const inserted = await db
      .prepare(
        `INSERT INTO reading_items (id,title,url,source,author,kind,minutes,why,section,topic,date,created_at,updated_at)
         VALUES (@id,@title,@url,@source,@author,@kind,@minutes,@why,@section,@topic,@day,@ts,@ts)
         ON CONFLICT (url) DO NOTHING RETURNING id`,
      )
      .get({
        id: newId(), title, url, day, ts: now(),
        source: text(item.source), author: text(item.author), kind: text(item.kind) || 'article',
        minutes: minutes > 0 ? minutes : null,
        why: text(item.why), section: text(item.section), topic: text(item.topic),
      })
    ;(inserted ? added : skipped).push(title)
  }
  return { date: day, added: added.length, skipped, invalid }
}

/** A few to read next (starred first, then newest) plus the size of the pile. */
export async function nextReading(limit) {
  const next = await db
    .prepare('SELECT * FROM reading_items WHERE read_at IS NULL ORDER BY saved DESC, date DESC, created_at LIMIT ?')
    .all(limit)
  const { c } = await db.prepare('SELECT COUNT(*)::int c FROM reading_items WHERE read_at IS NULL').get()
  return { next, unread: c }
}

/** Mark read / unread, star / unstar. Returns the updated row, or undefined if it doesn't exist. */
export async function updateReading(id, { read, saved }) {
  const ts = now()
  if (read !== undefined) await db.prepare('UPDATE reading_items SET read_at = ?, updated_at = ? WHERE id = ?').run(read ? ts : null, ts, id)
  if (saved !== undefined) await db.prepare('UPDATE reading_items SET saved = ?, updated_at = ? WHERE id = ?').run(saved ? 1 : 0, ts, id)
  return db.prepare('SELECT * FROM reading_items WHERE id = ?').get(id)
}

import { z } from 'zod'
import { db } from '../db/index.js'
import { addReading, updateReading } from '../lib/reading.js'

/** Reading list tools: the daily brief adds, the user reads from /reading. */
export function registerReadingTools(server, { jsonResult }) {
  server.registerTool(
    'add_reading',
    {
      description:
        "Add articles, papers, talks etc. to the user's reading list (Reading page + dashboard). Used by the daily brief for the day's list, and whenever the user wants something saved to read later. Links already on the list are skipped, so it is safe to call again.",
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD the list is for; defaults to today'),
        items: z
          .array(
            z.object({
              title: z.string(),
              url: z.string().describe('direct http(s) link'),
              source: z.string().optional().describe('outlet, journal or venue'),
              author: z.string().optional(),
              kind: z.string().optional().describe('article, paper, report, op-ed, literature, book, talk, event, conference, podcast, video'),
              minutes: z.number().optional().describe('rough reading time'),
              why: z.string().optional().describe('one or two sentences on why it is worth the time'),
              section: z.string().optional().describe('group label, e.g. "Justice & law"'),
              topic: z.string().optional().describe('topic label, e.g. "Courts & legal argument"'),
            }),
          )
          .min(1)
          .max(50),
      },
    },
    async ({ items, date }) => jsonResult(await addReading(items, date)),
  )

  server.registerTool(
    'list_reading',
    {
      description: 'List the reading list, starred then newest first. Use max_minutes when the user has limited time ("I have 10 minutes, what should I read?").',
      inputSchema: {
        status: z.enum(['unread', 'read', 'saved']).optional().describe('defaults to unread'),
        query: z.string().optional().describe('words in the title, summary, topic or source'),
        max_minutes: z.number().int().positive().optional(),
        section: z.string().optional().describe('group label fragment, e.g. "law"'),
        limit: z.number().int().min(1).max(100).optional().describe('default 20'),
      },
    },
    async ({ status = 'unread', query, max_minutes, section, limit = 20 }) => {
      const where = [{ unread: 'read_at IS NULL', read: 'read_at IS NOT NULL', saved: 'saved = 1' }[status]]
      const params = []
      if (query?.trim()) { where.push("concat_ws(' ', title, why, topic, source, author) ILIKE ?"); params.push(`%${query.trim()}%`) }
      if (max_minutes) { where.push('minutes <= ?'); params.push(max_minutes) }
      if (section) { where.push('(section ILIKE ? OR topic ILIKE ?)'); params.push(`%${section}%`, `%${section}%`) }
      const sql = `FROM reading_items WHERE ${where.join(' AND ')}`
      const { c } = await db.prepare(`SELECT COUNT(*)::int c ${sql}`).get(...params)
      const items = await db
        .prepare(`SELECT id, title, url, source, author, kind, minutes, why, section, topic, date, saved, read_at ${sql} ORDER BY saved DESC, date DESC, created_at LIMIT ?`)
        .all(...params, limit)
      return jsonResult({ status, total: c, items })
    },
  )

  const ids = z.array(z.string()).min(1).max(100).describe('ids from list_reading, add_reading or search')

  server.registerTool(
    'update_reading',
    {
      description: 'Mark reading items read or unread, or star or unstar them. Takes several ids at once.',
      inputSchema: { ids, read: z.boolean().optional(), saved: z.boolean().optional().describe('true = star') },
    },
    async ({ ids, read, saved }) => {
      if (read === undefined && saved === undefined) return jsonResult({ ok: false, message: 'Pass read or saved.' })
      const updated = []
      const not_found = []
      for (const id of ids) {
        const row = await updateReading(id, { read, saved })
        if (row) updated.push({ id, title: row.title, read: !!row.read_at, saved: !!row.saved })
        else not_found.push(id)
      }
      return jsonResult({ ok: updated.length > 0, updated, not_found })
    },
  )

  server.registerTool(
    'remove_reading',
    {
      description: 'Delete items from the reading list for good. If they were read, use update_reading with read: true instead.',
      inputSchema: { ids },
    },
    async ({ ids }) => {
      const removed = []
      for (const id of ids) {
        const row = await db.prepare('DELETE FROM reading_items WHERE id = ? RETURNING title').get(id)
        if (row) removed.push(row.title)
      }
      return jsonResult({ ok: removed.length > 0, removed })
    },
  )
}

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
        max_minutes: z.number().int().positive().optional(),
        section: z.string().optional().describe('group label fragment, e.g. "law"'),
        limit: z.number().int().min(1).max(100).optional().describe('default 20'),
      },
    },
    async ({ status = 'unread', max_minutes, section, limit = 20 }) => {
      const where = [{ unread: 'read_at IS NULL', read: 'read_at IS NOT NULL', saved: 'saved = 1' }[status]]
      const params = []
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

  server.registerTool(
    'update_reading',
    {
      description: 'Mark a reading item read/unread or star/unstar it, by id (from list_reading).',
      inputSchema: { id: z.string(), read: z.boolean().optional(), saved: z.boolean().optional() },
    },
    async ({ id, read, saved }) => {
      const row = await updateReading(id, { read, saved })
      return jsonResult(row ? { ok: true, id, title: row.title, read: !!row.read_at, saved: !!row.saved } : { ok: false, message: 'Reading item not found.' })
    },
  )
}

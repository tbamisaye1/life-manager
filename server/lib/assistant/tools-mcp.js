import { tool } from '@langchain/core/tools'
import { z } from 'zod'
import { completeTask, insertTaskRow, jsonResult } from '../../mcp/createServer.js'
import { registerReadingTools } from '../../mcp/readingTools.js'
import { registerShoppingTools } from '../../mcp/shoppingTools.js'

/** Give the in-app assistant the same shopping + reading tools Claude gets over MCP. */
export function buildMcpBackedTools({ record }) {
  const tools = []
  const server = {
    registerTool(name, { description, inputSchema }, handler) {
      const run = async (args) => {
        const { text } = (await handler(args)).content[0]
        if (!name.startsWith('list_') && JSON.parse(text).ok !== false) record(`${name.endsWith('reading') ? '📖' : '🛒'} ${name.replace('_', ' ')}`)
        return text
      }
      tools.push(tool(run, { name, description, schema: z.object(inputSchema) }))
    },
  }
  registerShoppingTools(server, { insertTaskRow, completeTask, jsonResult })
  registerReadingTools(server, { jsonResult })
  return tools
}

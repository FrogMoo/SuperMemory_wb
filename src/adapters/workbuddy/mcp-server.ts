/**
 * SuperMemory stdio MCP Server for WorkBuddy.
 *
 * Thin, zero-dependency JSON-RPC 2.0 stdio transport (verified against
 * WorkBuddy Desktop v5.13.1 inline `plugin.json.mcpServers`). Forwards all
 * tool executions to the single-owner Local Daemon (`daemon-client.ts`).
 * @module supermemory/adapters/workbuddy/mcp-server
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { callDaemonTool, ensureDaemon } from './daemon-client.ts'
import { WORKBUDDY_TOOL_DEFINITIONS } from './tool-runner.ts'

const SERVER_NAME = 'supermemory'
const SERVER_VERSION = '1.8.0'

interface JsonRpcRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

function send(message: Record<string, unknown>): void {
  process.stdout.write(JSON.stringify(message) + '\n')
}

function defaultCwd(): string {
  return process.env.CODEBUDDY_PROJECT_DIR?.trim() || process.cwd()
}

function defaultSessionId(): string {
  return process.env.CODEBUDDY_SESSION_ID?.trim()
    || process.env.WORKBUDDY_SESSION_ID?.trim()
    || 'wb-default'
}

async function handleRequest(req: JsonRpcRequest): Promise<void> {
  const { id, method, params } = req

  if (method === 'initialize') {
    const protocolVersion = typeof params?.protocolVersion === 'string'
      ? params.protocolVersion
      : '2024-11-05'
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      },
    })
    return
  }

  if (method === 'notifications/initialized') {
    // Best-effort daemon pre-warm so the first tool call is instant.
    void ensureDaemon().catch(() => {})
    return
  }

  if (method === 'ping') {
    send({ jsonrpc: '2.0', id, result: {} })
    return
  }

  if (method === 'resources/list') {
    send({ jsonrpc: '2.0', id, result: { resources: [] } })
    return
  }

  if (method === 'prompts/list') {
    send({ jsonrpc: '2.0', id, result: { prompts: [] } })
    return
  }

  if (method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: WORKBUDDY_TOOL_DEFINITIONS,
      },
    })
    return
  }

  if (method === 'tools/call') {
    const toolName = typeof params?.name === 'string' ? params.name : ''
    const rawArgs = (params?.arguments && typeof params.arguments === 'object'
      ? params.arguments
      : {}) as Record<string, unknown>

    if (!WORKBUDDY_TOOL_DEFINITIONS.some((t) => t.name === toolName)) {
      send({
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: ${toolName}` },
      })
      return
    }

    try {
      const result = await callDaemonTool(toolName, rawArgs, {
        cwd: defaultCwd(),
        sessionId: defaultSessionId(),
      })
      const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2)
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
        },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      send({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: `SuperMemory error (${toolName}): ${message}` }],
        },
      })
    }
    return
  }

  if (id !== undefined) {
    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    })
  }
}

export function startMcpStdioServer(): void {
  let buffer = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk
    for (;;) {
      const nl = buffer.indexOf('\n')
      if (nl < 0) break
      const line = buffer.slice(0, nl).trim()
      buffer = buffer.slice(nl + 1)
      if (!line) continue
      let req: JsonRpcRequest
      try {
        req = JSON.parse(line) as JsonRpcRequest
      } catch {
        continue
      }
      void handleRequest(req).catch((err) => {
        if (req.id !== undefined) {
          send({
            jsonrpc: '2.0',
            id: req.id,
            error: { code: -32603, message: String(err) },
          })
        }
      })
    }
  })
  process.stdin.resume()
}

function isMainEntry(): boolean {
  const entry = process.argv[1]
  if (!entry) return false
  try {
    return resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(entry).toLowerCase()
  } catch {
    return false
  }
}

if (isMainEntry()) {
  startMcpStdioServer()
}

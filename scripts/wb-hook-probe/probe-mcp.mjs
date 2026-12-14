#!/usr/bin/env node
/**
 * 零依赖极简 stdio MCP Server 探针
 *
 * 用于验证 WorkBuddy 能否加载插件自带的 `.mcp.json`、完成 JSON-RPC 握手、
 * 发现并调用 `sm_probe_ping` 工具，并记录调用时的 cwd 与环境变量。
 */
import { appendFileSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const PROBE_DIR = process.env.SM_PROBE_DIR || join(homedir(), '.workbuddy', 'sm-hook-probe')
const LOG_FILE = process.env.SM_PROBE_LOG || join(PROBE_DIR, 'events.jsonl')

function logEvent(event, extra = {}) {
  try {
    mkdirSync(dirname(LOG_FILE), { recursive: true })
    appendFileSync(LOG_FILE, JSON.stringify({
      ts: new Date().toISOString(),
      sourceMode: 'mcp',
      argEvent: event,
      effectiveEvent: event,
      processCwd: process.cwd(),
      env: {
        CODEBUDDY_PLUGIN_ROOT: process.env.CODEBUDDY_PLUGIN_ROOT ?? null,
        WORKBUDDY_PLUGIN_ROOT: process.env.WORKBUDDY_PLUGIN_ROOT ?? null,
        CODEBUDDY_PROJECT_DIR: process.env.CODEBUDDY_PROJECT_DIR ?? null,
      },
      ...extra,
    }) + '\n', 'utf8')
  } catch {
    // ignore
  }
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n')
}

function handleRequest(req) {
  const { id, method, params } = req
  if (method === 'initialize') {
    logEvent('MCP:initialize', { clientInfo: params?.clientInfo ?? null, protocolVersion: params?.protocolVersion ?? null })
    send({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: params?.protocolVersion || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'sm-hook-probe-mcp', version: '0.1.0' },
      },
    })
    return
  }

  if (method === 'notifications/initialized') {
    logEvent('MCP:initialized')
    return
  }

  if (method === 'ping') {
    send({ jsonrpc: '2.0', id, result: {} })
    return
  }

  if (method === 'tools/list') {
    logEvent('MCP:tools/list')
    send({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'sm_probe_ping',
            description: 'SuperMemory WorkBuddy 能力探针：验证插件 MCP 工具可被发现和调用，返回进程 cwd 与探针暗号 WB-PROBE-MCP-OK。',
            inputSchema: {
              type: 'object',
              properties: {
                note: { type: 'string', description: '可选备注文本' },
              },
            },
          },
        ],
      },
    })
    return
  }

  if (method === 'tools/call') {
    const toolName = params?.name
    const args = params?.arguments ?? {}
    logEvent('MCP:tools/call', { toolName, argKeys: Object.keys(args) })
    if (toolName === 'sm_probe_ping') {
      send({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                ok: true,
                token: 'WB-PROBE-MCP-OK',
                cwd: process.cwd(),
                nodeVersion: process.version,
                pluginRoot: process.env.CODEBUDDY_PLUGIN_ROOT ?? null,
                projectDir: process.env.CODEBUDDY_PROJECT_DIR ?? null,
                note: args.note ?? null,
              }, null, 2),
            },
          ],
        },
      })
      return
    }
    send({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Unknown tool: ${String(toolName)}` },
    })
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

logEvent('MCP:spawn')

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  buf += chunk
  for (;;) {
    const idx = buf.indexOf('\n')
    if (idx < 0) break
    const line = buf.slice(0, idx).trim()
    buf = buf.slice(idx + 1)
    if (!line) continue
    try {
      handleRequest(JSON.parse(line))
    } catch {
      // ignore malformed lines
    }
  }
})
process.stdin.resume()

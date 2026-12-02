import type { ServerWebSocket } from 'bun'
import { join } from 'node:path'
import { Jellyfin } from './src/server/jellyfin'

const jellyfin = await Jellyfin.start(join(import.meta.dir, 'vendor'))

const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']

interface Link {
  readonly upstream: WebSocket
  readonly pending: (string | Buffer)[]
}

function forward(req: Request, url: URL): Promise<Response> {
  const headers = new Headers(req.headers)
  for (const name of HOP_BY_HOP) headers.delete(name)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body
  return fetch(jellyfin.url(url), { method: req.method, headers, body, redirect: 'manual', decompress: false })
}

Bun.serve<Link>({
  port: 3000,
  idleTimeout: 0,
  fetch(req, server) {
    const url = new URL(req.url)
    if (req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const upstream = new WebSocket(jellyfin.url(url).replace(/^http/, 'ws'))
      const link: Link = { upstream, pending: [] }
      if (server.upgrade(req, { data: link })) return undefined
      upstream.close()
      return new Response('WebSocket upgrade failed', { status: 400 })
    }
    return forward(req, url)
  },
  websocket: {
    open(ws: ServerWebSocket<Link>) {
      const { upstream, pending } = ws.data
      upstream.onmessage = (e) => ws.send(e.data as string)
      upstream.onclose = () => ws.close()
      upstream.onopen = () => {
        for (const message of pending.splice(0)) upstream.send(message)
      }
    },
    message(ws, message) {
      const { upstream, pending } = ws.data
      if (upstream.readyState === WebSocket.OPEN) upstream.send(message)
      else pending.push(message)
    },
    close(ws) {
      ws.data.upstream.close()
    },
  },
})

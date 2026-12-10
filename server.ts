import type { ServerWebSocket } from 'bun'
import { join } from 'node:path'
import { Dopame } from './src/server/dopame/index'
import { Jellyfin } from './src/server/jellyfin'

const vendor = join(import.meta.dir, 'vendor')
const jellyfin = await Jellyfin.start(vendor)
jellyfin.ready.catch((error) => {
  console.error(error)
  process.exit(1)
})
jellyfin.exited.then((code) => {
  console.error(`Jellyfin exited with code ${code}; stopping so the backend starts again`)
  process.exit(1)
})
const dopame = new Dopame(
  (path) => jellyfin.url(new URL(path, 'http://jellyfin')),
  join(vendor, 'ffmpeg', 'ffmpeg'),
  join(process.cwd(), 'dopame'),
)

const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']

interface Link {
  readonly upstream: WebSocket
  readonly pending: (string | Buffer)[]
}

const WEB_ROOTS = ['/web', '/web/']
const RETRY_MS = 500
const RETRY_FOR_MS = 30_000

const refused = (error: unknown) => (error as { code?: string })?.code === 'ECONNREFUSED'

async function forward(req: Request, url: URL): Promise<Response> {
  const headers = new Headers(req.headers)
  for (const name of HOP_BY_HOP) headers.delete(name)
  const replayable = req.method === 'GET' || req.method === 'HEAD'
  const init = {
    method: req.method,
    headers,
    body: replayable ? undefined : req.body,
    redirect: 'manual',
    decompress: false,
  } as const
  const deadline = Date.now() + RETRY_FOR_MS
  for (;;) {
    try {
      return await fetch(jellyfin.url(url), init)
    } catch (error) {
      if (replayable && refused(error) && Date.now() <= deadline) {
        await Bun.sleep(RETRY_MS)
        continue
      }
      console.warn(`Jellyfin did not answer ${req.method} ${url.pathname}: ${(error as Error).message}`)
      return new Response('Jellyfin is not answering', { status: 503 })
    }
  }
}

Bun.serve<Link>({
  port: 3000,
  idleTimeout: 0,
  error(error) {
    console.warn(`request failed: ${error.message}`)
    return new Response('Internal error', { status: 500 })
  },
  async fetch(req, server) {
    await jellyfin.ready
    const url = new URL(req.url)
    if (req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const upstream = new WebSocket(jellyfin.url(url).replace(/^http/, 'ws'))
      const link: Link = { upstream, pending: [] }
      if (server.upgrade(req, { data: link })) return undefined
      upstream.close()
      return new Response('WebSocket upgrade failed', { status: 400 })
    }
    if (WEB_ROOTS.includes(url.pathname)) {
      return new Response(null, { status: 302, headers: { location: `/web/index.html${url.search}` } })
    }
    if (dopame.handles(url)) return dopame.handle(req, url)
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

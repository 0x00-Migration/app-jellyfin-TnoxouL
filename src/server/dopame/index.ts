import { join } from 'node:path'
import { Bookmarks } from './bookmarks'
import { Playback } from './playback'
import { failure, Upstream } from './upstream'

export class Dopame {
  private readonly upstream: Upstream
  private readonly playback: Playback
  private readonly bookmarks: Bookmarks

  constructor(jellyfin: (path: string) => string, ffmpeg: string, dataDir: string) {
    this.upstream = new Upstream(jellyfin)
    this.playback = new Playback(this.upstream, ffmpeg)
    this.bookmarks = new Bookmarks(join(dataDir, 'bookmarks.json'))
  }

  handles(url: URL): boolean {
    return url.pathname.startsWith('/dopame/')
  }

  async handle(req: Request, url: URL): Promise<Response> {
    const caller = await this.upstream.caller(req)
    if (!caller) return failure(401, 'not signed in')
    const [, , area, id] = url.pathname.split('/')
    if (area === 'playability' && req.method === 'GET') return this.playback.unplayable(caller)
    if (area === 'convert' && req.method === 'POST') return this.playback.convert(caller, await req.json())
    if (area === 'convert' && req.method === 'GET' && id) return this.playback.job(id)
    if (area === 'bookmarks') return this.bookmarks.handle(req, caller, url)
    return failure(404, 'not found')
  }
}

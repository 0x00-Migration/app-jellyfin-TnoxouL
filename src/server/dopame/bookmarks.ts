import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { type Caller, failure, json } from './upstream'

const NOTE_LIMIT = 200

interface Bookmark {
  readonly id: string
  readonly seconds: number
  readonly note: string
  readonly created: string
}

type ByUser = Record<string, Record<string, Bookmark[]>>

export class Bookmarks {
  constructor(private readonly file: string) {}

  async handle(req: Request, caller: Caller, url: URL): Promise<Response> {
    const all = await this.read()
    const mine = (all[caller.id] ??= {})
    const itemId = url.searchParams.get('itemId')
    if (req.method === 'GET') return json(itemId ? { [itemId]: mine[itemId] ?? [] } : mine)
    if (req.method === 'POST') {
      const body = (await req.json()) as { itemId?: unknown; seconds?: unknown; note?: unknown }
      if (typeof body.itemId !== 'string' || typeof body.seconds !== 'number' || body.seconds < 0) {
        return failure(400, 'itemId and seconds are required')
      }
      const bookmark: Bookmark = {
        id: crypto.randomUUID(),
        seconds: Math.round(body.seconds),
        note: typeof body.note === 'string' ? body.note.slice(0, NOTE_LIMIT) : '',
        created: new Date().toISOString(),
      }
      mine[body.itemId] = [...(mine[body.itemId] ?? []), bookmark].sort((a, b) => a.seconds - b.seconds)
      await this.save(all)
      return json(bookmark, 201)
    }
    if (req.method === 'DELETE' && itemId) {
      const id = url.searchParams.get('id')
      mine[itemId] = (mine[itemId] ?? []).filter((b) => b.id !== id)
      await this.save(all)
      return json({ deleted: id })
    }
    return failure(405, 'method not allowed')
  }

  private async read(): Promise<ByUser> {
    return existsSync(this.file) ? (JSON.parse(await readFile(this.file, 'utf8')) as ByUser) : {}
  }

  private async save(all: ByUser): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(`${this.file}.part`, JSON.stringify(all, null, 2))
    await rename(`${this.file}.part`, this.file)
  }
}

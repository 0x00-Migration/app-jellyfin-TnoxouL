import { cp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const DIST = join(ROOT, 'dist')

await rm(DIST, { recursive: true, force: true })
await mkdir(DIST, { recursive: true })
await cp(join(ROOT, 'vendor', 'jellyfin-web'), join(DIST, 'web'), { recursive: true })
await writeFile(
  join(DIST, 'index.html'),
  '<!doctype html><meta charset="utf-8"><title>Jellyfin</title><script>location.replace("web/index.html")</script>\n',
)

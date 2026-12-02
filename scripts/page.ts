import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const DIST = join(ROOT, 'dist')

await rm(DIST, { recursive: true, force: true })
await mkdir(DIST, { recursive: true })
await cp(join(ROOT, 'vendor', 'jellyfin-web'), join(DIST, 'web'), { recursive: true })
await cp(join(ROOT, 'page', 'index.html'), join(DIST, 'index.html'))
await cp(join(ROOT, 'page', 'acde.css'), join(DIST, 'web', 'acde.css'))

const html = join(DIST, 'web', 'index.html')
const page = await readFile(html, 'utf8')
if (!page.includes('</head>')) throw new Error('jellyfin-web index.html has no </head>')
await writeFile(html, page.replace('</head>', '<link rel="stylesheet" href="acde.css"></head>'))

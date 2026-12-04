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
const ACDE_DIR = 'acde'
const ACDE_ENTRIES = ['actions.js', 'a11y.js', 'tools.js']
await cp(join(ROOT, 'page', ACDE_DIR), join(DIST, 'web', ACDE_DIR), { recursive: true })
const entries = ACDE_ENTRIES.map((name) => `<script type="module" src="${ACDE_DIR}/${name}"></script>`).join('')
await writeFile(html, page.replace('</head>', `<link rel="stylesheet" href="acde.css">${entries}</head>`))

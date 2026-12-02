import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const VENDOR = join(ROOT, 'vendor')
const CACHE = join(VENDOR, '.downloads')

interface Part {
  readonly name: string
  readonly url: string
  readonly sha256: string
  readonly unpack: (archive: string, into: string) => Promise<void>
}

const tar = async (archive: string, into: string, ...args: string[]) => {
  await mkdir(into, { recursive: true })
  const run = Bun.spawn(['tar', '-xJf', archive, '-C', into, ...args], { stderr: 'inherit' })
  if ((await run.exited) !== 0) throw new Error(`tar failed on ${archive}`)
}

const PARTS: readonly Part[] = [
  {
    name: 'jellyfin',
    url: 'https://repo.jellyfin.org/files/server/linux/stable/v12.4/amd64/jellyfin_12.4-amd64.tar.xz',
    sha256: '29831bfda5699018d1d3058085c6b837fb31da34b5eab3c98259aa12da80375f',
    unpack: async (archive, into) => {
      await tar(archive, into, '--strip-components=1')
      await rm(join(VENDOR, 'jellyfin-web'), { recursive: true, force: true })
      await rename(join(into, 'jellyfin-web'), join(VENDOR, 'jellyfin-web'))
    },
  },
  {
    name: 'ffmpeg',
    url: 'https://github.com/jellyfin/jellyfin-ffmpeg/releases/download/v8.1.3-2/jellyfin-ffmpeg_8.1.3-2_portable_linux64-gpl.tar.xz',
    sha256: '1df84d04c4322902dba81c290508cdf3d89524d210b9fe03154bea6c4e3bfbb6',
    unpack: (archive, into) => tar(archive, into),
  },
]

async function download(part: Part): Promise<string> {
  const file = join(CACHE, `${part.name}-${part.sha256.slice(0, 12)}.tar.xz`)
  if (existsSync(file)) return file
  console.log(`vendor: downloading ${part.url}`)
  const res = await fetch(part.url)
  if (!res.ok) throw new Error(`${part.url}: HTTP ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  if (sha256 !== part.sha256) throw new Error(`${part.url}: sha256 ${sha256}, expected ${part.sha256}`)
  await mkdir(CACHE, { recursive: true })
  await writeFile(`${file}.part`, bytes)
  await rename(`${file}.part`, file)
  return file
}

async function install(part: Part): Promise<void> {
  const stamp = join(VENDOR, `.${part.name}.sha256`)
  if (existsSync(stamp) && (await Bun.file(stamp).text()) === part.sha256) return
  const archive = await download(part)
  const into = join(VENDOR, part.name)
  await rm(into, { recursive: true, force: true })
  await part.unpack(archive, into)
  await writeFile(stamp, part.sha256)
  console.log(`vendor: ${part.name} ready`)
}

for (const part of PARTS) await install(part)

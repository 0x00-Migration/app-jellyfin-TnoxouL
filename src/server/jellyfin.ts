import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const READY_TIMEOUT_MS = 120_000
const OPENSSL_MAJOR = '4'

const PORTS = { from: 20000, span: 40000, tries: 50 }

const taken = (port: number) =>
  Bun.connect({ hostname: '127.0.0.1', port, socket: { data() {} } }).then(
    (socket) => (socket.end(), true),
    () => false,
  )

async function freePort(): Promise<number> {
  for (let i = 0; i < PORTS.tries; i++) {
    const port = PORTS.from + Math.floor(Math.random() * PORTS.span)
    if (!(await taken(port))) return port
  }
  throw new Error('no free port on 127.0.0.1')
}

const NETWORK = (port: number) => `<?xml version="1.0" encoding="utf-8"?>
<NetworkConfiguration xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">
  <EnableHttps>false</EnableHttps>
  <InternalHttpPort>${port}</InternalHttpPort>
  <LocalNetworkAddresses><string>127.0.0.1</string></LocalNetworkAddresses>
  <EnableIPv6>false</EnableIPv6>
  <AutoDiscovery>false</AutoDiscovery>
  <EnableUPnP>false</EnableUPnP>
  <EnableRemoteAccess>false</EnableRemoteAccess>
</NetworkConfiguration>
`

async function writeNetwork(file: string, port: number): Promise<void> {
  if (!existsSync(file)) return writeFile(file, NETWORK(port))
  const xml = await readFile(file, 'utf8')
  await writeFile(file, xml.replace(/<InternalHttpPort>\d*<\/InternalHttpPort>/, `<InternalHttpPort>${port}</InternalHttpPort>`))
}

export class Jellyfin {
  readonly ready: Promise<void>

  private constructor(readonly port: number) {
    this.ready = this.answered()
  }

  static async start(vendor: string): Promise<Jellyfin> {
    const root = join(process.cwd(), 'jellyfin')
    const dirs = Object.fromEntries(['data', 'config', 'cache', 'log'].map((name) => [name, join(root, name)]))
    for (const dir of Object.values(dirs)) await mkdir(dir, { recursive: true })
    const port = await freePort()
    await writeNetwork(join(dirs.config, 'network.xml'), port)
    const args = ['--datadir', dirs.data, '--configdir', dirs.config, '--cachedir', dirs.cache, '--logdir', dirs.log]
    const programs = ['--ffmpeg', join(vendor, 'ffmpeg', 'ffmpeg'), '--webdir', join(vendor, 'jellyfin-web')]
    Bun.spawn([join(vendor, 'jellyfin', 'jellyfin'), ...args, ...programs, '--nonetchange'], {
      stdout: 'inherit',
      stderr: 'inherit',
      env: { ...process.env, DOTNET_OPENSSL_VERSION_OVERRIDE: OPENSSL_MAJOR },
    })
    return new Jellyfin(port)
  }

  url(from: URL): string {
    return `http://127.0.0.1:${this.port}${from.pathname}${from.search}`
  }

  private async answered(): Promise<void> {
    const deadline = Date.now() + READY_TIMEOUT_MS
    const probe = `http://127.0.0.1:${this.port}/System/Info/Public`
    while (Date.now() < deadline) {
      const ok = await fetch(probe, { keepalive: false, headers: { connection: 'close' } }).then(
        (r) => r.ok,
        () => false,
      )
      if (ok) return
      await Bun.sleep(500)
    }
    throw new Error(`Jellyfin did not answer on port ${this.port} within ${READY_TIMEOUT_MS / 1000} s`)
  }
}

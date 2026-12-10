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

const STARTED = 'Main: Startup complete'

async function relay(output: ReadableStream<Uint8Array>, onStarted: () => void): Promise<void> {
  const decoder = new TextDecoder()
  let tail = ''
  for await (const chunk of output) {
    const text = decoder.decode(chunk, { stream: true })
    process.stdout.write(text)
    if ((tail + text).includes(STARTED)) onStarted()
    tail = text.slice(-STARTED.length)
  }
}

function startup(output: ReadableStream<Uint8Array>): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Jellyfin did not finish starting within ${READY_TIMEOUT_MS / 1000} s`)),
      READY_TIMEOUT_MS,
    )
    const started = () => {
      clearTimeout(timer)
      resolve()
    }
    relay(output, started).then(() => reject(new Error('Jellyfin exited before it finished starting')), reject)
  })
}

export class Jellyfin {
  private constructor(
    readonly port: number,
    readonly ready: Promise<void>,
    readonly exited: Promise<number>,
  ) {}

  static async start(vendor: string): Promise<Jellyfin> {
    const root = join(process.cwd(), 'jellyfin')
    const dirs = Object.fromEntries(['data', 'config', 'cache', 'log'].map((name) => [name, join(root, name)]))
    for (const dir of Object.values(dirs)) await mkdir(dir, { recursive: true })
    const port = await freePort()
    await writeNetwork(join(dirs.config, 'network.xml'), port)
    const args = ['--datadir', dirs.data, '--configdir', dirs.config, '--cachedir', dirs.cache, '--logdir', dirs.log]
    const programs = ['--ffmpeg', join(vendor, 'ffmpeg', 'ffmpeg'), '--webdir', join(vendor, 'jellyfin-web')]
    const jellyfin = Bun.spawn([join(vendor, 'jellyfin', 'jellyfin'), ...args, ...programs, '--nonetchange'], {
      stdout: 'pipe',
      stderr: 'inherit',
      env: { ...process.env, DOTNET_OPENSSL_VERSION_OVERRIDE: OPENSSL_MAJOR },
    })
    return new Jellyfin(port, startup(jellyfin.stdout), jellyfin.exited)
  }

  url(from: URL): string {
    return `http://127.0.0.1:${this.port}${from.pathname}${from.search}`
  }
}

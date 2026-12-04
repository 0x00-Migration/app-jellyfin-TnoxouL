import { existsSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { type Caller, failure, json, type Upstream } from './upstream'

const TICKS_PER_SECOND = 10_000_000
const DIRECT_CONTAINERS = ['.mp4', '.m4v', '.mov']
const DIRECT_VIDEO = ['h264']
const DIRECT_AUDIO = ['aac', 'mp3']
const CONVERTED_SUFFIX = ' (Dopame).mp4'

interface Stream {
  readonly Type: string
  readonly Codec?: string
}

interface Item {
  readonly Id: string
  readonly Name: string
  readonly Path?: string
  readonly RunTimeTicks?: number
  readonly MediaStreams?: readonly Stream[]
}

interface Job {
  readonly id: string
  readonly itemId: string
  readonly output: string
  state: 'running' | 'done' | 'failed'
  progress: number
  error?: string
}

const codecOf = (item: Item, type: string) => item.MediaStreams?.find((s) => s.Type === type)?.Codec?.toLowerCase()

const reasonsOf = (item: Item): string[] => {
  const container = extname(item.Path ?? '').toLowerCase()
  const video = codecOf(item, 'Video')
  const audio = codecOf(item, 'Audio')
  const reasons: string[] = []
  if (!DIRECT_CONTAINERS.includes(container)) reasons.push(`容器 ${container.slice(1) || '未知'}`)
  if (!video || !DIRECT_VIDEO.includes(video)) reasons.push(`视频编码 ${video ?? '未知'}`)
  if (audio && !DIRECT_AUDIO.includes(audio)) reasons.push(`音频编码 ${audio}`)
  return reasons
}

const convertedPathOf = (path: string) => join(dirname(path), `${basename(path, extname(path))}${CONVERTED_SUFFIX}`)

export class Playback {
  private readonly jobs = new Map<string, Job>()

  constructor(
    private readonly upstream: Upstream,
    private readonly ffmpeg: string,
  ) {}

  async unplayable(caller: Caller): Promise<Response> {
    const query = new URLSearchParams({
      userId: caller.id,
      recursive: 'true',
      includeItemTypes: 'Movie,Episode,Video',
      fields: 'MediaStreams,Path',
    })
    const found = await this.upstream.get<{ Items: Item[] }>(caller, `/Items?${query}`)
    const items = found?.Items ?? []
    const paths = new Set(items.map((item) => item.Path))
    return json(
      items
        .filter((item) => item.Path && !item.Path.endsWith(CONVERTED_SUFFIX) && !paths.has(convertedPathOf(item.Path)))
        .map((item) => ({ id: item.Id, name: item.Name, file: basename(item.Path ?? ''), reasons: reasonsOf(item) }))
        .filter((entry) => entry.reasons.length),
    )
  }

  async convert(caller: Caller, body: { itemId?: unknown }): Promise<Response> {
    if (!caller.admin) return failure(403, 'administrator only')
    if (typeof body.itemId !== 'string') return failure(400, 'itemId is required')
    const running = [...this.jobs.values()].find((job) => job.itemId === body.itemId && job.state === 'running')
    if (running) return json(running)
    const query = new URLSearchParams({ userId: caller.id, fields: 'Path,MediaStreams' })
    const item = await this.upstream.get<Item>(caller, `/Items/${encodeURIComponent(body.itemId)}?${query}`)
    if (!item?.Path || !existsSync(item.Path)) return failure(404, 'the file of this item was not found')
    if (!reasonsOf(item).length) return failure(409, `“${item.Name}”已经能直接播放，不用转码`)
    const job: Job = {
      id: crypto.randomUUID(),
      itemId: item.Id,
      output: convertedPathOf(item.Path),
      state: 'running',
      progress: 0,
    }
    this.jobs.set(job.id, job)
    void this.run(job, item, caller)
    return json(job, 202)
  }

  job(id: string): Response {
    const job = this.jobs.get(id)
    return job ? json(job) : failure(404, 'no such conversion')
  }

  private async run(job: Job, item: Item, caller: Caller): Promise<void> {
    const video = codecOf(item, 'Video')
    const audio = codecOf(item, 'Audio')
    const partial = `${job.output}.part.mp4`
    const proc = Bun.spawn(
      [
        this.ffmpeg,
        '-hide_banner',
        '-nostdin',
        '-y',
        '-i',
        item.Path ?? '',
        '-map',
        '0:v:0',
        '-map',
        '0:a:0?',
        ...(video && DIRECT_VIDEO.includes(video)
          ? ['-c:v', 'copy']
          : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p']),
        ...(audio && DIRECT_AUDIO.includes(audio) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k']),
        '-movflags',
        '+faststart',
        '-progress',
        'pipe:1',
        '-nostats',
        partial,
      ],
      { stdout: 'pipe', stderr: 'pipe' },
    )
    const seconds = (item.RunTimeTicks ?? 0) / TICKS_PER_SECOND
    const decoder = new TextDecoder()
    for await (const chunk of proc.stdout) {
      const done = /out_time_us=(\d+)/.exec(decoder.decode(chunk))
      if (done && seconds > 0) job.progress = Math.min(0.99, Number(done[1]) / 1e6 / seconds)
    }
    if ((await proc.exited) !== 0) {
      job.state = 'failed'
      job.error = (await new Response(proc.stderr).text()).trim().split('\n').slice(-3).join('\n')
      await rm(partial, { force: true })
      return
    }
    await rename(partial, job.output)
    await this.upstream.refreshLibrary(caller)
    job.progress = 1
    job.state = 'done'
  }
}

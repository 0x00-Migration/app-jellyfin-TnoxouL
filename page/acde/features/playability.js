import { api, fail } from '../jellyfin.js'
import { notify } from '../notify.js'

const POLL_MS = 1000

export const unplayable = (ctx) => api(ctx, '/dopame/playability')

export async function convert(ctx, itemId, onProgress = () => {}) {
  let job = await api(ctx, '/dopame/convert', { method: 'POST', body: { itemId } })
  while (job.state === 'running') {
    onProgress(job.progress)
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    job = await api(ctx, `/dopame/convert/${job.id}`)
  }
  if (job.state === 'failed') fail('convert_failed', `转码失败：${job.error ?? '未知原因'}`)
  onProgress(1)
  await notify(`转码完成：${job.output.split('/').pop()}`, `convert-${itemId}`)
  return job.output
}

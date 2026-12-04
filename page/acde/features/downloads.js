import { api, fail } from '../jellyfin.js'

const VIDEO = /\.(mp4|m4v|mkv|mov|avi|webm|ts|wmv|flv|mpg|mpeg)$/i
const fsModule = import('acde:fs')

export async function videosInDownloads() {
  const { fs } = await fsModule
  const { entries } = await fs.list('downloads')
  return entries.filter((e) => e.kind === 'file' && VIDEO.test(e.name)).map((e) => ({ name: e.name, size: e.size }))
}

export async function moveToVideos(ctx, names, onProgress = () => {}) {
  const { fs } = await fsModule
  const available = new Set((await videosInDownloads()).map((v) => v.name))
  const missing = names.filter((name) => !available.has(name))
  if (missing.length) fail('not_found', `“下载”里没有这些视频：${missing.join('、')}`)
  for (const [index, name] of names.entries()) {
    onProgress(index / names.length, name)
    await fs.copy('downloads', name, 'videos', '')
    await fs.delete('downloads', name)
  }
  await api(ctx, '/Library/Refresh', { method: 'POST' })
  onProgress(1)
  return names
}

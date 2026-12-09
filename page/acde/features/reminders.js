import { api, session } from '../jellyfin.js'
import { notify } from '../notify.js'
import { videosInDownloads } from './downloads.js'

const POLL_MS = 10_000
const FIRST_CHECK_MS = 5_000
const NAMED = 3
const DOWNLOADS_SEEN = 'dopame.downloadsSeen'

let knownCount = null

async function newestMedia(ctx, limit) {
  const query = new URLSearchParams({
    userId: ctx.userId,
    recursive: 'true',
    mediaTypes: 'Video,Audio,Photo,Book',
    sortBy: 'DateCreated',
    sortOrder: 'Descending',
    limit: String(limit),
  })
  return api(ctx, `/Items?${query}`)
}

async function checkLibrary() {
  const ctx = await session()
  const { TotalRecordCount: count } = await newestMedia(ctx, 0)
  const added = knownCount === null ? 0 : count - knownCount
  knownCount = count
  if (added <= 0) return
  const { Items } = await newestMedia(ctx, Math.min(added, NAMED))
  const names = Items.map((item) => item.Name).join('、')
  await notify(`媒体库新增 ${added} 个：${names}${added > NAMED ? ' 等' : ''}`, 'library')
}

async function checkDownloads() {
  const videos = await videosInDownloads()
  const seen = videos.map((v) => v.name).sort().join('\n')
  if (!videos.length || seen === localStorage.getItem(DOWNLOADS_SEEN)) return
  localStorage.setItem(DOWNLOADS_SEEN, seen)
  await notify(`“下载”里有 ${videos.length} 个新视频，可导入媒体库`, 'downloads')
}

export function startReminders() {
  setTimeout(() => checkDownloads().catch(() => {}), FIRST_CHECK_MS)
  setInterval(() => checkLibrary().catch(() => {}), POLL_MS)
}

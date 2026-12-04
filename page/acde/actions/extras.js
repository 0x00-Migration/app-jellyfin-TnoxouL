import { addBookmark, allBookmarks, bookmarksOf, clock, nowPlaying } from '../features/bookmarks.js'
import { moveToVideos, videosInDownloads } from '../features/downloads.js'
import { saveCsv, watchReport } from '../features/history.js'
import { convert, unplayable } from '../features/playability.js'
import { fail, navigate, requireAdmin, seconds, session, text } from '../jellyfin.js'
import { findItem, itemById, playItem } from './media.js'

const MAX_DAYS = 366

export async function check_playability() {
  const ctx = await session()
  const items = await unplayable(ctx)
  const summary = items.length
    ? `有 ${items.length} 个文件不能直接播放，可用 convert_for_playback 转码`
    : '全部视频都能直接播放'
  return { items, summary }
}

export async function convert_for_playback(args, call) {
  const wanted = text(args, 'item', { max: 200 })
  const ctx = await session()
  requireAdmin(ctx)
  const item = await findItem(ctx, wanted)
  const path = await convert(ctx, item.id, (done) => call.progress(done, `转码“${item.name}”`))
  const output = path.split('/').pop()
  return {
    id: item.id,
    name: item.name,
    output,
    summary: `已把“${item.name}”转成可直接播放的 MP4，存在原文件旁边：${output}`,
  }
}

export async function list_downloads() {
  const videos = await videosInDownloads()
  return {
    videos,
    summary: `“下载”里有 ${videos.length} 个视频${videos.length ? `：${videos.map((v) => v.name).join('、')}` : ''}`,
  }
}

export async function import_downloads(args, call) {
  const { files } = args
  if (files !== undefined && (!Array.isArray(files) || files.some((f) => typeof f !== 'string' || !f))) {
    fail('bad_args', '参数 files 应为文件名数组')
  }
  const ctx = await session()
  requireAdmin(ctx)
  const names = files ?? (await videosInDownloads()).map((v) => v.name)
  if (!names.length) fail('nothing_to_do', '“下载”里没有视频')
  await moveToVideos(ctx, names, (done, name) => call.progress(done, name ? `移动 ${name}` : '刷新媒体库'))
  navigate('home')
  return { moved: names, summary: `已把 ${names.length} 个视频移到“视频”并刷新媒体库：${names.join('、')}` }
}

export async function add_bookmark(args) {
  const note = text(args, 'note', { required: false, max: 200 }) ?? ''
  const at = seconds(args, 'seconds', { required: false })
  const wanted = text(args, 'item', { required: false, max: 200 })
  const ctx = await session()
  const current = wanted ? null : await nowPlaying(ctx)
  const item = wanted ? await findItem(ctx, wanted) : { id: current.itemId, name: current.name }
  const position = at ?? current?.seconds
  if (position === undefined) fail('bad_args', '不在播放时要给出 seconds')
  const bookmark = await addBookmark(ctx, item.id, position, note)
  return {
    ...bookmark,
    item: item.name,
    summary: `已在“${item.name}”的 ${clock(bookmark.seconds)} 处加书签${note ? `：${note}` : ''}`,
  }
}

const bookmarksByItem = async (ctx, wanted) => {
  if (!wanted) return allBookmarks(ctx)
  const item = await findItem(ctx, wanted)
  return { [item.id]: await bookmarksOf(ctx, item.id) }
}

export async function list_bookmarks(args) {
  const wanted = text(args, 'item', { required: false, max: 200 })
  const ctx = await session()
  const bookmarks = []
  for (const [itemId, marks] of Object.entries(await bookmarksByItem(ctx, wanted))) {
    if (!marks?.length) continue
    const { name } = await itemById(ctx, itemId)
    for (const mark of marks)
      bookmarks.push({ item_id: itemId, item: name, id: mark.id, seconds: mark.seconds, note: mark.note })
  }
  return { bookmarks, summary: `共 ${bookmarks.length} 个书签` }
}

export async function play_bookmark(args) {
  const wanted = text(args, 'item', { max: 200 })
  const which = text(args, 'bookmark', { required: false, max: 200 })
  const ctx = await session()
  const item = await findItem(ctx, wanted)
  const marks = (await bookmarksOf(ctx, item.id)) ?? []
  if (!marks.length) fail('not_found', `“${item.name}”还没有书签`)
  const mark = which ? marks.find((m) => m.id === which || m.note.includes(which)) : marks[marks.length - 1]
  if (!mark)
    fail(
      'not_found',
      `“${item.name}”没有匹配“${which}”的书签；现有：${marks.map((m) => `${clock(m.seconds)} ${m.note}`).join('、')}`,
    )
  await playItem(ctx, item, mark.seconds)
  return {
    item: item.name,
    seconds: mark.seconds,
    note: mark.note,
    summary: `从书签 ${clock(mark.seconds)}${mark.note ? `（${mark.note}）` : ''} 开始播放“${item.name}”`,
  }
}

export async function watch_report(args) {
  const days = args.days ?? 7
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) fail('bad_args', `参数 days 应为 1 到 ${MAX_DAYS} 的整数`)
  const ctx = await session()
  const report = await watchReport(ctx, { days })
  const file = args.save === false ? null : await saveCsv(report)
  const minutes = report.rows.reduce((sum, r) => sum + r.minutes, 0)
  return {
    ...report,
    file,
    summary: `最近 ${days} 天共 ${report.rows.length} 条观看记录，约 ${minutes} 分钟${file ? `，已存到“文档”：${file}` : ''}`,
  }
}

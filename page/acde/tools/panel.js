import { allBookmarks, clock, deleteBookmark } from '../features/bookmarks.js'
import { moveToVideos, videosInDownloads } from '../features/downloads.js'
import { saveCsv, watchReport } from '../features/history.js'
import { convert, unplayable } from '../features/playability.js'
import { itemById, playItem } from '../actions/media.js'
import { session } from '../jellyfin.js'
import { attempt, button, h, section, statusLine, toast } from './ui.js'

const PANEL = 'dopamePanel'
const REPORT_DAYS = [7, 30, 90]
const MB = 1_048_576

const percent = (done) => `${Math.round(done * 100)}%`

function playabilitySection(ctx) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  const row = (item) => {
    const start = button(
      '转码',
      () =>
        attempt(status, async () => {
          start.disabled = true
          const output = await convert(
            ctx,
            item.id,
            (done) => (status.textContent = `转码“${item.name}” ${percent(done)}`),
          )
          return `已转出 ${output.split('/').pop()}，媒体库正在刷新`
        }).finally(() => (start.disabled = false)),
      { 'aria-label': `转码 ${item.name}` },
    )
    return h('li', {}, h('span', {}, `${item.name}：${item.reasons.join('、')}`), ctx.admin && start)
  }
  const check = button('检查媒体库', () =>
    attempt(status, async () => {
      const items = await unplayable(ctx)
      list.replaceChildren(...items.map(row))
      return items.length ? `有 ${items.length} 个视频不能直接播放` : '全部视频都能直接播放'
    }),
  )
  return section('播放体检', check, status, list)
}

function downloadsSection(ctx) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  let names = []
  const move = button(
    '全部移到“视频”',
    () =>
      attempt(status, async () => {
        await moveToVideos(ctx, names, (_, name) => (status.textContent = name ? `移动 ${name}` : '刷新媒体库'))
        const moved = names.length
        names = []
        list.replaceChildren()
        move.disabled = true
        return `已移动 ${moved} 个视频，媒体库正在刷新`
      }),
    { disabled: '' },
  )
  const look = button('查看“下载”', () =>
    attempt(status, async () => {
      const videos = await videosInDownloads()
      names = videos.map((v) => v.name)
      list.replaceChildren(...videos.map((v) => h('li', {}, `${v.name}（${(v.size / MB).toFixed(1)} MB）`)))
      move.disabled = !names.length
      return videos.length ? `“下载”里有 ${videos.length} 个视频` : '“下载”里没有视频'
    }),
  )
  return section('整理下载', look, ctx.admin && move, status, list)
}

function historySection(ctx) {
  const status = statusLine()
  const days = h(
    'select',
    { class: 'dopameSelect', 'aria-label': '统计天数' },
    REPORT_DAYS.map((d) => h('option', { value: d }, `最近 ${d} 天`)),
  )
  const save = button('导出 CSV 到“文档”', () =>
    attempt(status, async () => {
      const report = await watchReport(ctx, { days: Number(days.value) })
      const file = await saveCsv(report)
      return `${report.rows.length} 条记录，已存为 ${file}`
    }),
  )
  return section('观看记录', days, save, status)
}

function bookmarksSection(ctx, closePanel) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  const row = (item, mark) => {
    const label = `${item.name} ${clock(mark.seconds)}${mark.note ? ` ${mark.note}` : ''}`
    const play = button(
      '播放',
      () =>
        attempt(status, async () => {
          await playItem(ctx, item, mark.seconds)
          closePanel()
        }),
      { 'aria-label': `从书签播放 ${label}` },
    )
    const remove = button(
      '删除',
      () =>
        attempt(status, async () => {
          await deleteBookmark(ctx, item.id, mark.id)
          entry.remove()
          return `已删除书签 ${label}`
        }),
      { 'aria-label': `删除书签 ${label}` },
    )
    const entry = h('li', {}, h('span', {}, label), play, remove)
    return entry
  }
  const load = button(
    '刷新',
    () =>
      attempt(status, async () => {
        const rows = []
        for (const [itemId, marks] of Object.entries(await allBookmarks(ctx))) {
          if (!marks.length) continue
          const item = await itemById(ctx, itemId)
          rows.push(...marks.map((mark) => row(item, mark)))
        }
        list.replaceChildren(...rows)
        return rows.length ? `共 ${rows.length} 个书签` : '还没有书签，播放时点“加书签”'
      }),
    { 'aria-label': '刷新书签' },
  )
  load.click()
  return section('我的书签', load, status, list)
}

export async function openPanel() {
  document.querySelector(`.${PANEL}`)?.remove()
  const ctx = await session().catch((error) => toast(error.message))
  if (!ctx) return
  const close = () => panel.remove()
  const panel = h(
    'div',
    { class: PANEL, role: 'dialog', 'aria-label': 'Dopame 工具' },
    h(
      'div',
      { class: 'dopamePanelBody' },
      h('header', {}, h('h2', {}, 'Dopame 工具'), button('关闭', close, { 'aria-label': '关闭 Dopame 工具' })),
      playabilitySection(ctx),
      downloadsSection(ctx),
      historySection(ctx),
      bookmarksSection(ctx, close),
    ),
  )
  panel.addEventListener('keydown', (event) => event.key === 'Escape' && close())
  document.body.append(panel)
}

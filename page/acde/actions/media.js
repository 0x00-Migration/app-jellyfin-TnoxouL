import { api, fail, navigate, seconds, session, TICKS_PER_SECOND, text } from '../jellyfin.js'

const ITEM_TYPES = { movie: 'Movie', series: 'Series', episode: 'Episode', music: 'Audio' }
const LIMIT = 20
const OVERVIEW = 200

const describe = (item) => ({
  id: item.Id,
  name: item.Name,
  type: item.Type,
  year: item.ProductionYear ?? null,
  seconds: item.RunTimeTicks ? Math.round(item.RunTimeTicks / TICKS_PER_SECOND) : null,
  overview: item.Overview?.slice(0, OVERVIEW) ?? null,
})

const searchItems = async (ctx, filters) => {
  const query = new URLSearchParams({
    userId: ctx.userId,
    recursive: 'true',
    includeItemTypes: filters.types,
    fields: 'Overview,Genres',
    limit: String(LIMIT),
  })
  if (filters.title) query.set('searchTerm', filters.title)
  if (filters.year) query.set('years', String(filters.year))
  if (filters.genre) query.set('genres', filters.genre)
  if (filters.person) query.set('person', filters.person)
  const { Items } = await api(ctx, `/Items?${query}`)
  return Items.map(describe)
}

export const findItem = async (ctx, wanted) => {
  const looksLikeId = /^[0-9a-f]{32}$/i.test(wanted)
  const byId = looksLikeId ? await api(ctx, `/Items/${wanted}?userId=${ctx.userId}`).catch(() => null) : null
  if (byId?.Id) return describe(byId)
  const found = await searchItems(ctx, { title: wanted, types: Object.values(ITEM_TYPES).join(',') })
  const exact = found.filter((item) => item.name.toLowerCase() === wanted.toLowerCase())
  const candidates = exact.length ? exact : found
  if (candidates.length === 1) return candidates[0]
  if (!candidates.length) fail('not_found', `没找到“${wanted}”`)
  fail('ambiguous', `“${wanted}”对应多个条目，请用编号：${candidates.map((i) => `${i.name}（${i.year ?? '?'}）${i.id}`).join('、')}`)
}

const playerOf = async (ctx) => {
  const sessions = await api(ctx, `/Sessions?deviceId=${encodeURIComponent(ctx.deviceId)}`)
  const player = sessions.find((s) => s.SupportsRemoteControl)
  if (!player) fail('no_player', '找不到这个窗口的播放会话，请先在 Jellyfin 窗口里打开首页')
  return player
}

const command = (ctx, player, path) => api(ctx, `/Sessions/${player.Id}/Playing${path}`, { method: 'POST' })

const START_WAIT_MS = 10000
const POLL_MS = 300

const waitUntilPlaying = async (ctx, itemId) => {
  const deadline = Date.now() + START_WAIT_MS
  while (Date.now() < deadline) {
    if ((await playerOf(ctx)).NowPlayingItem?.Id === itemId) return
    await new Promise((resolve) => setTimeout(resolve, POLL_MS))
  }
  fail('not_started', '播放没有开始，请看 Jellyfin 窗口里的提示')
}

export async function playItem(ctx, item, start) {
  if (item.seconds !== null && start >= item.seconds) fail('bad_args', `起始时间超出片长（${item.seconds} 秒）`)
  const player = await playerOf(ctx)
  const query = new URLSearchParams({
    playCommand: 'PlayNow',
    itemIds: item.id,
    startPositionTicks: String(Math.round(start * TICKS_PER_SECOND)),
  })
  await command(ctx, player, `?${query}`)
  await waitUntilPlaying(ctx, item.id)
}

export const itemById = async (ctx, id) => describe(await api(ctx, `/Items/${id}?userId=${ctx.userId}`))

export async function search_media(args) {
  const title = text(args, 'title', { required: false, max: 200 })
  const genre = text(args, 'genre', { required: false, max: 100 })
  const person = text(args, 'person', { required: false, max: 100 })
  const { year } = args
  if (year !== undefined && (!Number.isInteger(year) || year < 1800 || year > 3000)) fail('bad_args', '参数 year 应为四位年份')
  const type = args.type ?? 'any'
  if (type !== 'any' && !ITEM_TYPES[type]) fail('bad_args', `参数 type 只能是 any、${Object.keys(ITEM_TYPES).join('、')}`)
  if (!title && !genre && !person && year === undefined) fail('bad_args', 'title、year、genre、person 至少给一个')
  const ctx = await session()
  const types = type === 'any' ? Object.values(ITEM_TYPES).join(',') : ITEM_TYPES[type]
  const items = await searchItems(ctx, { title, year, genre, person, types })
  if (title) navigate(`search?query=${encodeURIComponent(title)}`)
  const names = items.slice(0, 5).map((i) => i.name).join('、')
  return { items, summary: `找到 ${items.length} 个条目${names ? `：${names}` : ''}` }
}

export async function play_media(args) {
  const wanted = text(args, 'item', { max: 200 })
  const start = seconds(args, 'start_seconds', { required: false }) ?? 0
  const ctx = await session()
  const item = await findItem(ctx, wanted)
  await playItem(ctx, item, start)
  const summary = `开始播放“${item.name}”${start ? `，从第 ${start} 秒开始` : ''}`
  return { id: item.id, name: item.name, start_seconds: start, summary }
}

export async function seek_playback(args) {
  const target = seconds(args, 'seconds')
  const ctx = await session()
  const player = await playerOf(ctx)
  if (!player.NowPlayingItem) fail('not_playing', '当前没有在播放')
  await command(ctx, player, `/Seek?seekPositionTicks=${Math.round(target * TICKS_PER_SECOND)}`)
  return { seconds: target, summary: `已跳到第 ${target} 秒` }
}

export async function stop_playback() {
  const ctx = await session()
  const player = await playerOf(ctx)
  if (!player.NowPlayingItem) fail('not_playing', '当前没有在播放')
  await command(ctx, player, '/Stop')
  return { summary: `已停止播放“${player.NowPlayingItem.Name}”` }
}

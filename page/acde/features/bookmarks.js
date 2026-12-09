import { api, fail, TICKS_PER_SECOND } from '../jellyfin.js'

export async function nowPlaying(ctx) {
  const sessions = await api(ctx, `/Sessions?deviceId=${encodeURIComponent(ctx.deviceId)}`)
  const player = sessions.find((s) => s.NowPlayingItem)
  if (!player) fail('not_playing', '当前没有在播放')
  return {
    itemId: player.NowPlayingItem.Id,
    name: player.NowPlayingItem.Name,
    seconds: Math.round(
      document.querySelector('video, audio')?.currentTime ?? (player.PlayState?.PositionTicks ?? 0) / TICKS_PER_SECOND,
    ),
  }
}

export const bookmarksOf = async (ctx, itemId) =>
  (await api(ctx, `/dopame/bookmarks?itemId=${encodeURIComponent(itemId)}`))[itemId]

export const allBookmarks = (ctx) => api(ctx, '/dopame/bookmarks')

export const addBookmark = (ctx, itemId, seconds, note) =>
  api(ctx, '/dopame/bookmarks', { method: 'POST', body: { itemId, seconds, note } })

export const deleteBookmark = (ctx, itemId, id) =>
  api(ctx, `/dopame/bookmarks?itemId=${encodeURIComponent(itemId)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' })

export const clock = (total) => {
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

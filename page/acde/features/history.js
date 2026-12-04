import { api, TICKS_PER_SECOND } from '../jellyfin.js'

const DAY = 86_400_000
const COLUMNS = ['用户', '标题', '类型', '最近观看', '观看分钟', '看完']

const watchedSeconds = (item) => {
  const runtime = (item.RunTimeTicks ?? 0) / TICKS_PER_SECOND
  if (item.UserData?.Played) return runtime
  return Math.min(runtime || Infinity, (item.UserData?.PlaybackPositionTicks ?? 0) / TICKS_PER_SECOND)
}

const usersOf = async (ctx) => {
  if (!ctx.admin) return [{ Id: ctx.userId, Name: (await api(ctx, '/Users/Me')).Name }]
  return api(ctx, '/Users')
}

const itemsOf = async (ctx, user) => {
  const query = new URLSearchParams({
    recursive: 'true',
    includeItemTypes: 'Movie,Episode,Audio,Video',
    sortBy: 'DatePlayed',
    sortOrder: 'Descending',
    fields: 'UserData',
    enableUserData: 'true',
    limit: '500',
  })
  const { Items } = await api(ctx, `/Users/${user.Id}/Items?${query}`)
  return Items
}

export async function watchReport(ctx, { days = 7 } = {}) {
  const to = new Date()
  const from = new Date(to - days * DAY)
  const rows = []
  for (const user of await usersOf(ctx)) {
    for (const item of await itemsOf(ctx, user)) {
      const last = item.UserData?.LastPlayedDate ? new Date(item.UserData.LastPlayedDate) : null
      if (!last || last < from) continue
      rows.push({
        user: user.Name,
        title: item.Name,
        type: item.Type,
        last_played: last.toISOString(),
        minutes: Math.round(watchedSeconds(item) / 60),
        finished: Boolean(item.UserData?.Played),
      })
    }
  }
  return { from: from.toISOString(), to: to.toISOString(), rows }
}

const cell = (value) => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function toCsv(rows) {
  const lines = rows.map((r) =>
    [r.user, r.title, r.type, r.last_played, r.minutes, r.finished ? '是' : '否'].map(cell).join(','),
  )
  return `\uFEFF${[COLUMNS.join(','), ...lines].join('\r\n')}\r\n`
}

export async function saveCsv(report) {
  const { fs } = await import('acde:fs')
  const name = `Jellyfin 观看记录 ${report.from.slice(0, 10)} 至 ${report.to.slice(0, 10)}.csv`
  await fs.writeFile('documents', name, toCsv(report.rows))
  return name
}

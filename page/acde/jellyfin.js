export class ActionFailure extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const fail = (code, message) => {
  throw new ActionFailure(code, message)
}

const CLIENT = 'Dopame'

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return text
  }
}

const messageOf = (data) => {
  if (typeof data?.Message === 'string') return data.Message
  if (typeof data?.title === 'string') return data.title
  if (typeof data?.error === 'string') return data.error
  return typeof data === 'string' && data ? data.slice(0, 300) : null
}

const authorization = (deviceId, token) =>
  `MediaBrowser Client="${CLIENT}", Device="${CLIENT}", DeviceId="${deviceId}", Version="1", Token="${token}"`

export async function session() {
  const credentials = parse(localStorage.getItem('jellyfin_credentials')) ?? {}
  const server = credentials.Servers?.find((s) => s.AccessToken) ?? null
  const deviceId = localStorage.getItem('_deviceId2')
  if (!server || !deviceId) fail('not_signed_in', '请先在 Jellyfin 窗口里登录')
  const ctx = { token: server.AccessToken, userId: server.UserId, deviceId }
  const me = await fetch('/Users/Me', { headers: { Authorization: authorization(deviceId, ctx.token) } })
  if (!me.ok) fail('not_signed_in', '登录已失效，请先在 Jellyfin 窗口里重新登录')
  return { ...ctx, admin: Boolean((await me.json()).Policy?.IsAdministrator) }
}

export function requireAdmin(ctx) {
  if (!ctx.admin) fail('forbidden', '这件事要管理员账号来做，当前登录的不是管理员')
}

export async function api(ctx, path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { Authorization: authorization(ctx.deviceId, ctx.token), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = parse(await res.text())
  if (res.status === 401) fail('not_signed_in', '登录已失效，请先在 Jellyfin 窗口里重新登录')
  if (res.status === 403) fail('forbidden', messageOf(data) ?? '当前账号没有权限做这件事')
  if (!res.ok) fail('upstream_error', messageOf(data) ?? `Jellyfin 返回 ${res.status}`)
  return data
}

export function pick(items, wanted, kind, nameOf = (item) => item.name) {
  const key = String(wanted).trim()
  const byId = items.find((item) => item.id === key)
  if (byId) return byId
  const named = items.filter((item) => nameOf(item).toLowerCase() === key.toLowerCase())
  if (named.length === 1) return named[0]
  if (named.length > 1) {
    fail('ambiguous', `有 ${named.length} 个${kind}叫“${key}”，请用编号：${named.map((i) => i.id).join('、')}`)
  }
  const known = items.map(nameOf).slice(0, 20).join('、')
  fail('not_found', `没有叫“${key}”的${kind}${known ? `；现有：${known}` : ''}`)
}

export function text(args, key, { required = true, max = 255, pattern, hint } = {}) {
  const value = args[key]
  if (value === undefined || value === null || value === '') {
    if (required) fail('bad_args', `缺少参数 ${key}`)
    return undefined
  }
  if (typeof value !== 'string') fail('bad_args', `参数 ${key} 应为文字`)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) fail('bad_args', `参数 ${key} 不能为空，且不超过 ${max} 个字符`)
  if (pattern && !pattern.test(trimmed)) fail('bad_args', `参数 ${key} 格式不对${hint ? `：${hint}` : ''}`)
  return trimmed
}

export function seconds(args, key, { required = true } = {}) {
  const value = args[key]
  if (value === undefined || value === null) {
    if (required) fail('bad_args', `缺少参数 ${key}`)
    return undefined
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail('bad_args', `参数 ${key} 应为不小于 0 的秒数`)
  return value
}

export const TICKS_PER_SECOND = 10_000_000

export function navigate(route) {
  window.Dashboard?.navigate(route)?.catch?.(() => {})
}

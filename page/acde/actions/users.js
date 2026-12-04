import { api, fail, navigate, pick, requireAdmin, session, text } from '../jellyfin.js'
import { findLibraries, librariesOf } from './libraries.js'

const scopeOf = (libraries) =>
  libraries.length ? `只能看：${libraries.map((l) => l.name).join('、')}` : '不能看任何媒体库'
const namesOf = (libraries, ids) => libraries.filter((l) => ids.includes(l.id)).map((l) => l.name)

const libraryNames = (args) => {
  const { libraries } = args
  if (libraries === undefined) return undefined
  if (!Array.isArray(libraries) || libraries.some((l) => typeof l !== 'string' || !l.trim())) {
    fail('bad_args', '参数 libraries 应为媒体库名称或编号的数组')
  }
  return libraries
}

const restrict = async (ctx, userId, libraryIds) => {
  const { Policy } = await api(ctx, `/Users/${userId}`)
  await api(ctx, `/Users/${userId}/Policy`, {
    method: 'POST',
    body: { ...Policy, EnableAllFolders: false, EnabledFolders: libraryIds },
  })
}

const usersOf = async (ctx) =>
  (await api(ctx, '/Users')).map((user) => ({ id: user.Id, name: user.Name, policy: user.Policy }))

export async function list_users() {
  const ctx = await session()
  requireAdmin(ctx)
  const [users, libraries] = await Promise.all([usersOf(ctx), librariesOf(ctx)])
  navigate('dashboard/users')
  return {
    users: users.map(({ id, name, policy }) => ({
      id,
      name,
      admin: Boolean(policy?.IsAdministrator),
      all_libraries: Boolean(policy?.EnableAllFolders),
      libraries: policy?.EnableAllFolders
        ? libraries.map((l) => l.name)
        : namesOf(libraries, policy?.EnabledFolders ?? []),
    })),
    summary: `共 ${users.length} 个用户`,
  }
}

export async function create_user(args) {
  const name = text(args, 'name', { max: 100 })
  const password = text(args, 'password', { max: 100 })
  const wanted = libraryNames(args)
  const ctx = await session()
  requireAdmin(ctx)
  const libraries = wanted ? await findLibraries(ctx, wanted) : null
  const user = await api(ctx, '/Users/New', { method: 'POST', body: { Name: name, Password: password } })
  if (libraries) await restrict(ctx, user.Id, libraries.map((l) => l.id))
  navigate(`dashboard/users/${user.Id}/profile`)
  const scope = libraries ? scopeOf(libraries) : '能看全部媒体库'
  return { id: user.Id, name, libraries: libraries?.map((l) => l.name) ?? 'all', summary: `已新建用户 ${name}，${scope}` }
}

export async function set_user_libraries(args) {
  const wanted = text(args, 'user', { max: 100 })
  const names = libraryNames(args)
  if (!names) fail('bad_args', '缺少参数 libraries（空数组表示都不能看）')
  const ctx = await session()
  requireAdmin(ctx)
  const user = pick(await usersOf(ctx), wanted, '用户')
  if (user.policy?.IsAdministrator) fail('forbidden', '管理员能看全部媒体库，不能限制')
  const libraries = await findLibraries(ctx, names)
  await restrict(ctx, user.id, libraries.map((l) => l.id))
  navigate(`dashboard/users/${user.id}/profile`)
  const summary = `用户 ${user.name} 现在${scopeOf(libraries)}`
  return { id: user.id, name: user.name, libraries: libraries.map((l) => l.name), summary }
}

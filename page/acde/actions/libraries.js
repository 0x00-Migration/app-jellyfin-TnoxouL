import { api, fail, navigate, pick, requireAdmin, session, text } from '../jellyfin.js'

const TYPES = { movies: '电影', tvshows: '剧集', music: '音乐' }

export async function librariesOf(ctx) {
  const folders = await api(ctx, '/Library/VirtualFolders')
  return folders.map((folder) => ({
    id: folder.ItemId,
    name: folder.Name,
    type: folder.CollectionType ?? null,
    folders: folder.Locations ?? [],
  }))
}

export const findLibraries = async (ctx, wanted) => {
  const libraries = await librariesOf(ctx)
  return wanted.map((name) => pick(libraries, name, '媒体库'))
}

export async function list_libraries() {
  const ctx = await session()
  const libraries = await librariesOf(ctx)
  navigate('dashboard/libraries')
  const names = libraries.map((l) => l.name).join('、')
  return { libraries, summary: `共 ${libraries.length} 个媒体库${names ? `：${names}` : ''}` }
}

export async function list_folders(args) {
  const path = text(args, 'path', { required: false, max: 1000 })
  const ctx = await session()
  requireAdmin(ctx)
  const query = new URLSearchParams({ path: path ?? '', includeDirectories: 'true', includeFiles: 'false' })
  const entries = await api(ctx, path ? `/Environment/DirectoryContents?${query}` : '/Environment/Drives')
  const folders = entries.map((entry) => ({ name: entry.Name, path: entry.Path }))
  return { path: path ?? null, folders, summary: `${path ?? '根目录'}下有 ${folders.length} 个文件夹` }
}

export async function add_library(args) {
  const name = text(args, 'name', { max: 100 })
  const type = args.type ?? 'movies'
  if (!TYPES[type]) fail('bad_args', `参数 type 只能是 ${Object.keys(TYPES).join('、')}`)
  const folder = text(args, 'folder', { max: 1000 })
  const ctx = await session()
  requireAdmin(ctx)
  const query = new URLSearchParams({ name, collectionType: type, paths: folder, refreshLibrary: 'true' })
  await api(ctx, `/Library/VirtualFolders?${query}`, { method: 'POST', body: { LibraryOptions: {} } })
  const library = (await librariesOf(ctx)).find((l) => l.name === name)
  navigate('dashboard/libraries')
  return {
    id: library?.id ?? null,
    name,
    type,
    folder,
    summary: `已建${TYPES[type]}媒体库“${name}”（${folder}），正在扫描，扫完后条目会出现在首页`,
  }
}

import { actions } from 'acde:actions'
import * as extras from './actions/extras.js'
import * as libraries from './actions/libraries.js'
import * as media from './actions/media.js'
import * as users from './actions/users.js'
import { ActionFailure } from './jellyfin.js'

const HANDLERS = {
  list_libraries: libraries.list_libraries,
  list_folders: libraries.list_folders,
  add_library: libraries.add_library,
  search_media: media.search_media,
  play_media: media.play_media,
  seek_playback: media.seek_playback,
  stop_playback: media.stop_playback,
  list_users: users.list_users,
  create_user: users.create_user,
  set_user_libraries: users.set_user_libraries,
  check_playability: extras.check_playability,
  convert_for_playback: extras.convert_for_playback,
  list_downloads: extras.list_downloads,
  import_downloads: extras.import_downloads,
  add_bookmark: extras.add_bookmark,
  list_bookmarks: extras.list_bookmarks,
  play_bookmark: extras.play_bookmark,
  watch_report: extras.watch_report,
}

const NEXT = {
  add_library: () => ['扫描在后台进行，新条目进库时会发系统通知；之后用 search_media 找片子'],
  search_media: (out) => (out.items.length ? ['用 play_media 播放其中一部，传编号最准'] : []),
  play_media: () => ['用 seek_playback 跳转、add_bookmark 记下当前位置、stop_playback 停止'],
  play_bookmark: () => ['用 seek_playback 跳转、stop_playback 停止'],
  check_playability: (out) => (out.items.length ? ['用 convert_for_playback 把这些文件转成能直接播放的 MP4'] : []),
  convert_for_playback: () => ['用 play_media 播放转好的文件'],
  list_downloads: (out) => (out.videos.length ? ['用 import_downloads 把这些视频放进“视频”媒体库'] : []),
  import_downloads: () => ['新条目进库时会发系统通知；之后用 search_media 找到它们'],
  create_user: () => ['用 set_user_libraries 调整这个用户能看的媒体库'],
  add_bookmark: () => ['以后用 play_bookmark 从书签处接着看'],
}

const withNext = (name, output) => {
  const next = NEXT[name]?.(output) ?? []
  return next.length ? { ...output, next } : output
}

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: withNext(name, await run(args ?? {}, call)) }
    } catch (error) {
      return asError(error)
    }
  })
}

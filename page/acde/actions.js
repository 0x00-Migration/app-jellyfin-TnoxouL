import { actions } from 'acde:actions'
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
}

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: await run(args ?? {}, call) }
    } catch (error) {
      return asError(error)
    }
  })
}

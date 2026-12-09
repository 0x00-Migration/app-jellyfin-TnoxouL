const TITLE = 'Jellyfin'

export async function notify(body, tag) {
  if (typeof Notification === 'undefined') return
  const allowed = Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted'
  if (allowed) new Notification(TITLE, { body, tag })
}

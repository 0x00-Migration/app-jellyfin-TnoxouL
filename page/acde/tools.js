import { addBookmark, clock, nowPlaying } from './features/bookmarks.js'
import { startReminders } from './features/reminders.js'
import { resumeInterruptedScan } from './features/scan.js'
import { session } from './jellyfin.js'
import { openPanel } from './tools/panel.js'
import { h, toast } from './tools/ui.js'

const TOOLS = 'Dopame 工具'

const iconButton = (className, icon, label, onclick) =>
  h(
    'button',
    { type: 'button', class: className, title: label, 'aria-label': label, onclick },
    h('span', { class: `material-icons ${icon}`, 'aria-hidden': 'true' }),
  )

async function bookmarkHere() {
  try {
    const ctx = await session()
    const current = await nowPlaying(ctx)
    await addBookmark(ctx, current.itemId, current.seconds, '')
    toast(`已在 ${clock(current.seconds)} 加书签`)
  } catch (error) {
    toast(error.message)
  }
}

const searchButtons = () =>
  [
    document.querySelector('.MuiAppBar-root [data-testid="SearchIcon"]')?.closest('a, button'),
    document.querySelector('.headerRight .headerSearchButton'),
  ].filter(Boolean)

function mount() {
  resumeInterruptedScan()
  for (const search of searchButtons()) {
    if (search.parentElement.querySelector('.dopameToolsButton')) continue
    search.before(
      iconButton(
        `${search.getAttribute('class').replace('headerSearchButton', '')} dopameToolsButton`,
        'build',
        TOOLS,
        openPanel,
      ),
    )
  }
  for (const osd of document.querySelectorAll('.videoOsdBottom .buttons')) {
    if (osd.querySelector('.dopameBookmarkButton')) continue
    const button = iconButton(
      'autoSize paper-icon-button-light dopameBookmarkButton',
      'bookmark_add',
      '加书签',
      bookmarkHere,
    )
    osd.insertBefore(button, osd.querySelector('.btnUserRating'))
  }
}

startReminders()
new MutationObserver(mount).observe(document.body, { childList: true, subtree: true })
mount()

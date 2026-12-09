import { api, session } from '../jellyfin.js'

const SCAN = 'RefreshLibrary'
const TOKEN = /"AccessToken":"(\w+)"/

let checkedFor = null

async function resume() {
  const ctx = await session()
  if (!ctx.admin) return
  const [folders, items, tasks] = await Promise.all([
    api(ctx, '/Library/VirtualFolders'),
    api(ctx, `/Items?userId=${ctx.userId}&recursive=true&mediaTypes=Video,Audio,Photo,Book&limit=0`),
    api(ctx, '/ScheduledTasks?isHidden=false'),
  ])
  const scanning = tasks.find((task) => task.Key === SCAN)?.State !== 'Idle'
  if (folders.length && !items.TotalRecordCount && !scanning) await api(ctx, '/Library/Refresh', { method: 'POST' })
}

export function resumeInterruptedScan() {
  const token = TOKEN.exec(localStorage.getItem('jellyfin_credentials') ?? '')?.[1] ?? null
  if (!token || token === checkedFor) return
  checkedFor = token
  resume().catch(() => {})
}

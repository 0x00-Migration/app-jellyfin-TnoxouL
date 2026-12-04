import { api, session } from '../jellyfin.js'

const SCAN = 'RefreshLibrary'
const UNFINISHED = [undefined, 'Aborted', 'Cancelled', 'Failed']
const TOKEN = /"AccessToken":"(\w+)"/

let checkedFor = null

async function resume() {
  const ctx = await session()
  if (!ctx.admin) return
  const tasks = await api(ctx, '/ScheduledTasks?isHidden=false')
  const scan = tasks.find((task) => task.Key === SCAN)
  if (scan?.State === 'Idle' && UNFINISHED.includes(scan.LastExecutionResult?.Status)) {
    await api(ctx, '/Library/Refresh', { method: 'POST' })
  }
}

export function resumeInterruptedScan() {
  const token = TOKEN.exec(localStorage.getItem('jellyfin_credentials') ?? '')?.[1] ?? null
  if (!token || token === checkedFor) return
  checkedFor = token
  resume().catch(() => {})
}

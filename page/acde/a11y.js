import { startNaming } from './a11y/engine.js'

const zh = navigator.language.toLowerCase().startsWith('zh')
const say = (chinese, english) => (zh ? chinese : english)

const textOf = (el) => el?.textContent?.replace(/\s+/g, ' ').trim() || null
const ICON_WORD = /^[a-z_]+$/
const firstLine = (el) =>
  el?.innerText
    ?.split('\n')
    .map((line) => line.trim())
    .find((line) => line && !ICON_WORD.test(line)) ?? null
const cardName = (el) =>
  textOf(el.closest('.card')?.querySelector('.cardText')) ?? firstLine(el.closest('.MuiCard-root')) ?? ''
const classesOf = (el) => (el.getAttribute('class') ?? '').split(/\s+/)
const checkboxOf = (label) => label.querySelector('input[is="emby-checkbox"]')

const ICONS = {
  more_vert: say('更多操作', 'More actions'),
  more_horiz: say('更多操作', 'More actions'),
  close: say('关闭', 'Close'),
  arrow_back: say('返回', 'Back'),
  add: say('添加', 'Add'),
  edit: say('编辑', 'Edit'),
  delete: say('删除', 'Delete'),
  search: say('搜索', 'Search'),
  folder: say('选择文件夹', 'Choose folder'),
}

const MUI_ICONS = { MoreVertIcon: 'more_vert', ArrowBackIcon: 'arrow_back', CloseIcon: 'close', AddIcon: 'add' }

const iconOf = (el) => {
  const mui = el.querySelector('svg[data-testid]')?.getAttribute('data-testid')
  if (MUI_ICONS[mui]) return MUI_ICONS[mui]
  const icon = el.querySelector('.material-icons, [class*="material-icons"]')
  return icon ? (textOf(icon) ?? classesOf(icon).find((name) => ICONS[name])) : null
}

const rules = [
  {
    selector: 'label.emby-checkbox-label',
    role: 'checkbox',
    force: true,
    name: (label) => textOf(label.querySelector('.checkboxLabel')) ?? textOf(label),
    state: (label) => ({
      'aria-checked': String(Boolean(checkboxOf(label)?.checked)),
      'aria-disabled': String(Boolean(checkboxOf(label)?.disabled)),
    }),
  },
  { selector: 'input[is="emby-checkbox"]', hide: true },
  { selector: '#txtUsername', force: true, name: () => say('用户名', 'User name') },
  { selector: '.osdPositionSlider', name: () => say('播放进度', 'Playback position') },
  { selector: '.osdVolumeSlider', name: () => say('音量', 'Volume') },
  {
    selector: '.cardContent[href*="/dashboard/users/"]',
    name: (el) => say(`打开用户 ${cardName(el)}`, `Open user ${cardName(el)}`).trim(),
  },
  { selector: '.MuiCardActionArea-root', force: true, name: (el) => cardName(el) || null },
  {
    selector: '.card button, .MuiCard-root button',
    name: (el) => (ICONS[iconOf(el)] ? `${ICONS[iconOf(el)]}${cardName(el) ? `: ${cardName(el)}` : ''}` : null),
  },
  {
    selector: '.btnRemovePath',
    name: (el) => {
      const folder = firstLine(el.closest('.listItem')) ?? ''
      return say(`移除文件夹 ${folder}`, `Remove folder ${folder}`).trim()
    },
  },
  { selector: 'button, a', name: (el) => ICONS[iconOf(el)] ?? null },
]

startNaming({ rules, dialogs: '.dialog, .dialogContainer > div' })

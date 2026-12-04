const CONTROLS = 'input:not([type=hidden]), textarea, select, [role=combobox], [role=textbox], [contenteditable=true]'
const DIALOGS = '[role=dialog], .modal-content'
const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role=heading], .modal-title'
const TITLES = '[class*=title]'
const LABELS = 'label, .form-label, [class*=label]'
const LABEL_LEVELS = 6
const MAX_LABEL = 60
const WATCHED = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['class', 'aria-checked', 'checked'],
}

const textOf = (el) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? ''

const labelled = (el) =>
  Boolean(
    el.getAttribute('aria-label')?.trim() || el.getAttribute('aria-labelledby') || el.getAttribute('title')?.trim(),
  )

const hasName = (el) => {
  if (labelled(el)) return true
  if (el.labels && [...el.labels].some((label) => textOf(label))) return true
  if ((el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && el.placeholder?.trim()) return true
  if (el.matches(CONTROLS)) return false
  return Boolean(textOf(el)) || Boolean(el.querySelector('img[alt]:not([alt=""])'))
}

const precedes = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
const WORDS = /[\p{L}\p{N}]/u

const shortText = (el) => {
  const text = textOf(el)
  return text && text.length <= MAX_LABEL && WORDS.test(text) ? text : null
}

const siblingLabel = (node) => {
  const prev = node.previousElementSibling
  return prev && !prev.matches(CONTROLS) && !prev.querySelector(CONTROLS) ? shortText(prev) : null
}

export function fieldLabel(el) {
  for (let node = el, level = 0; node.parentElement && level < LABEL_LEVELS; node = node.parentElement, level++) {
    const labels = [...node.parentElement.querySelectorAll(LABELS)]
    const label = labels.filter((c) => precedes(c, el) && !c.contains(el)).at(-1)
    const text = shortText(label) ?? siblingLabel(node)
    if (text) return text
  }
  return null
}

const nameDialog = (dialog) => {
  if (!dialog.getAttribute('role')) dialog.setAttribute('role', 'dialog')
  if (labelled(dialog)) return
  const title = textOf(dialog.querySelector(HEADINGS) ?? dialog.querySelector(TITLES))
  if (title) dialog.setAttribute('aria-label', title)
}

const nameControl = (el) => {
  if (hasName(el)) return
  const label = fieldLabel(el)
  if (label) el.setAttribute('aria-label', label)
}

const applyRule = (rule) => {
  for (const el of document.querySelectorAll(rule.selector)) {
    if (rule.hide) {
      el.setAttribute('aria-hidden', 'true')
      continue
    }
    for (const [key, value] of Object.entries(rule.state?.(el) ?? {})) {
      if (el.getAttribute(key) !== value) el.setAttribute(key, value)
    }
    if (!rule.force && hasName(el)) continue
    const name = rule.name(el)
    if (!name) continue
    if (rule.role && el.getAttribute('role') !== rule.role) el.setAttribute('role', rule.role)
    if (el.getAttribute('aria-label') !== name) el.setAttribute('aria-label', name)
  }
}

export function startNaming({ rules, dialogs = '', style = '' }) {
  if (style) document.head.append(Object.assign(document.createElement('style'), { textContent: style }))
  const dialogSelector = [DIALOGS, dialogs].filter(Boolean).join(', ')
  let pending = false
  const apply = () => {
    pending = false
    for (const rule of rules) applyRule(rule)
    document.querySelectorAll(dialogSelector).forEach(nameDialog)
    document.querySelectorAll(CONTROLS).forEach(nameControl)
  }
  const schedule = () => {
    if (pending) return
    pending = true
    requestAnimationFrame(apply)
  }
  document.addEventListener('input', schedule, true)
  document.addEventListener('change', schedule, true)
  new MutationObserver(schedule).observe(document.documentElement, WATCHED)
  schedule()
}

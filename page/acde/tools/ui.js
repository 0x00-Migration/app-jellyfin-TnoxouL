const TOAST_MS = 3000

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (value !== undefined && value !== null) el.setAttribute(key, value)
  }
  el.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false))
  return el
}

export const button = (label, onclick, props = {}) =>
  h('button', { type: 'button', class: 'dopameButton', onclick, ...props }, label)

export function toast(message) {
  const el = h('div', { class: 'dopameToast', role: 'status' }, message)
  document.body.append(el)
  setTimeout(() => el.remove(), TOAST_MS)
}

export async function attempt(status, run) {
  status.textContent = '处理中…'
  try {
    status.textContent = (await run()) ?? ''
  } catch (error) {
    status.textContent = error.message
  }
}

export const section = (title, ...children) =>
  h('section', { class: 'dopameSection', 'aria-label': title }, h('h3', {}, title), ...children)

export const statusLine = () => h('p', { class: 'dopameStatus', role: 'status' })

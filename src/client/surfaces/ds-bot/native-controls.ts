import { en, zh, type Key } from '../../locales.ts'

export type NativeWindow = Window & typeof globalThis
export const nativePanel = '.bt-panel:not([data-leaving])'
export const nativeChat = '.dsb-conversation-seat:not([hidden]) .dsb-chat'
export const nativeSource = '[data-text-interaction-source]'
export const nativeInput = 'textarea[data-bt-composer-input]'

export function nativeText(doc: Document) {
  return (key: Key, vars: Record<string, string | number> = {}): string => {
    const dictionary = doc.documentElement.lang.startsWith('zh') ? zh : en
    return dictionary[key].replace(/\{(\w+)\}/g, (match, name: string) => String(vars[name] ?? match))
  }
}

export function activeBotId(doc: Document): string | undefined {
  const ids = new Set(Array.from(doc.querySelectorAll<HTMLElement>(
    '.bt-side button[data-bot-id][aria-current="page"]',
  ), button => button.dataset.botId).filter(Boolean))
  return ids.size === 1 ? [...ids][0] : undefined
}

function ownedPanel(doc: Document): HTMLElement | null {
  const activeName = doc.querySelector('.bt-side button[data-bot-id][aria-current="page"] :is(.bt-tile-name, .bt-row-title)')?.textContent
  const title = (activeName ?? doc.querySelector('.dsb-head .bt-head button.bt-pill .bt-pill-name')?.textContent)?.trim()
  const panel = doc.querySelector<HTMLElement>(nativePanel)
  const panelName = panel?.querySelector<HTMLButtonElement>('button.bt-ptab-bot')?.title
    ?? panel?.querySelector<HTMLButtonElement>('.bt-drawer-name')?.textContent?.trim()
  return title && panelName === title ? panel : null
}

export function writeNativeInput(win: NativeWindow, input: HTMLTextAreaElement | HTMLInputElement, text: string): void {
  const prototype = input instanceof win.HTMLTextAreaElement ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype
  // Call the DOM setter so React's controlled input observes a real change on the input event.
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(input, text)
  input.dispatchEvent(new win.Event('input', { bubbles: true }))
}

export function waitForControl<T>(doc: Document, read: () => T | null, valid: () => boolean, signal: AbortSignal): Promise<T | null> {
  const win = doc.defaultView!
  return new Promise(resolve => {
    if (signal.aborted || !valid()) { resolve(null); return }
    const current = read()
    if (current) { resolve(current); return }
    const observer = new win.MutationObserver(() => {
      if (!valid()) { finish(null); return }
      const value = read()
      if (value) finish(value)
    })
    const timer = win.setTimeout(() => finish(null), 1200)
    function finish(value: T | null) {
      win.clearTimeout(timer)
      observer.disconnect()
      signal.removeEventListener('abort', abort)
      resolve(value)
    }
    function abort() { finish(null) }
    observer.observe(doc.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['aria-expanded', 'aria-selected', 'data-selected', 'data-view', 'aria-current', 'hidden', 'disabled'] })
    signal.addEventListener('abort', abort, { once: true })
  })
}

const panelLabels = {
  side: ['Side chat', '侧边对话', 'Chat lateral', 'Discussion parallèle', 'サイドチャット', '사이드 채팅', 'Nebenchat'],
  browser: ['New browser tab', '新建浏览器页', 'Nueva pestaña del navegador', 'Nouvel onglet de navigateur', '新しいブラウザタブ', '새 브라우저 탭', 'Neuer Browser-Tab'],
  firstBrowser: ['Browser', '浏览器', 'Navegador', 'Navigateur', 'ブラウザ', '브라우저'],
}

/** Use the real right-panel button and its menu; no renderer internals or guessed RPC. */
async function pickNativePanelAction(doc: Document, action: 'side' | 'browser', valid: () => boolean, signal: AbortSignal): Promise<boolean> {
  if (!valid() || signal.aborted) return false
  const tabMenu = `${nativePanel} > .bt-ptabs button.bt-ptab-new`
  const detailsMenu = `${nativePanel}[data-view="details"]:not(:has(> .bt-ptabs)) > .bt-panel-view > .bt-drawer-top [data-info-row="more"] button.bt-round`
  if (!doc.querySelector(nativePanel)) {
    const pill = doc.querySelector<HTMLButtonElement>('.dsb-head .bt-head button.bt-pill[aria-expanded="false"]:not([data-memory])')
    if (!pill) return false
    pill.click()
  }
  const plus = await waitForControl(doc, () => ownedPanel(doc)?.querySelector<HTMLButtonElement>(`${tabMenu}, ${detailsMenu}`) ?? null, valid, signal)
  if (!plus || !valid()) return false
  const opened = plus.getAttribute('aria-expanded') !== 'true'
  if (opened) plus.click()
  const item = await waitForControl(doc, () => {
    const options = plus.closest('.bt-pmenu')?.querySelectorAll<HTMLButtonElement>('.bt-pmenu-pop:not([data-leaving]) button[role="menuitem"]')
    const labels = action === 'browser' && plus.matches(detailsMenu) ? panelLabels.firstBrowser : panelLabels[action]
    return [...options ?? []].find(candidate => labels.includes(candidate.textContent?.trim() ?? '')) ?? null
  }, valid, signal)
  if (item && valid() && ownedPanel(doc)?.contains(item) && !signal.aborted) { item.click(); return true }
  if (opened && valid() && plus.isConnected && plus.getAttribute('aria-expanded') === 'true') plus.click()
  return false
}

const sideTabs = `${nativePanel} .bt-ptab-side[data-side]`
const sideInput = `${nativePanel}[data-view="side"] textarea.bt-side-input`

export async function openNativeSideDraft(doc: Document, chat: Element, text: string, signal: AbortSignal): Promise<boolean> {
  const bot = activeBotId(doc)
  if (!bot) return false
  const valid = () => doc.querySelector(nativeChat) === chat && activeBotId(doc) === bot
  if (!valid() || signal.aborted) return false
  const tabs = [...ownedPanel(doc)?.querySelectorAll<HTMLElement>(sideTabs) ?? []]
  const tab = tabs.find(element => element.hasAttribute('data-selected')) ?? tabs.at(-1)
  if (tab) {
    if (!tab.hasAttribute('data-selected')) tab.querySelector<HTMLButtonElement>('button[role="tab"]')?.click()
  } else if (!await pickNativePanelAction(doc, 'side', valid, signal)) return false
  const input = await waitForControl(doc, () => ownedPanel(doc)?.querySelector<HTMLTextAreaElement>(sideInput) ?? null, valid, signal)
  if (!input || input.disabled || !valid() || signal.aborted) return false
  const existing = input.value
  writeNativeInput(doc.defaultView!, input, `${existing}${existing.trim() ? '\n\n' : ''}${text}`)
  input.focus()
  input.setSelectionRange(input.value.length, input.value.length)
  return true
}

export async function openNativeBrowserTab(doc: Document, url: string, signal: AbortSignal): Promise<boolean> {
  const bot = activeBotId(doc)
  const chat = doc.querySelector(nativeChat)
  if (!bot || !chat || signal.aborted) return false
  const valid = () => doc.querySelector(nativeChat) === chat && activeBotId(doc) === bot
  const tabs = `${nativePanel} [data-tab]`
  const old = new Set(Array.from(doc.querySelectorAll<HTMLElement>(tabs), tab => tab.dataset.tab))
  if (!await pickNativePanelAction(doc, 'browser', valid, signal)) return false
  const form = await waitForControl(doc, () => {
    const panel = ownedPanel(doc)
    const active = panel?.querySelector<HTMLElement>(`${tabs}[data-selected]`)
    if (!active || old.has(active.dataset.tab)) return null
    return panel?.querySelector<HTMLFormElement>(`${nativePanel}[data-view="browser"] form.bt-browser-address`) ?? null
  }, valid, signal)
  const input = form?.querySelector<HTMLInputElement>('input')
  if (!form || !input || input.disabled || !valid() || signal.aborted) return false
  const win = doc.defaultView!
  writeNativeInput(win, input, url)
  // The native address form submits its React-controlled value.
  if (valid() && form.isConnected && !signal.aborted) form.requestSubmit()
  return true
}

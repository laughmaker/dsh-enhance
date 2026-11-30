import { installFileMenu, isAbsolutePath, normalizeMentionPath, normalizeWebLink, type FileMenuTarget } from '../../file-menu.ts'
import { activeBotId, nativeChat, nativePanel, nativeText, openNativeBrowserTab } from './native-controls.ts'

interface WorkspaceTarget { sessionId: string; path: string }
interface FilePreview {
  kind: string
  text?: string
  base64?: string
  mime?: string
  size?: number
  truncated?: boolean
  convertedFrom?: string
}
interface NativeApp {
  openInApp?: {
    list(target: WorkspaceTarget): Promise<{ apps?: { id: string; name: string; category: string }[] }>
    open(id: string, target: WorkspaceTarget): Promise<{ ok?: boolean }>
  }
}

export function nativeWorkspaceTarget(target: FileMenuTarget): WorkspaceTarget {
  if (!target.nativeSessionId || target.current?.() === false) throw new Error('This conversation is no longer open')
  return { sessionId: target.nativeSessionId, path: target.path }
}

export function workspacePreviewBytes(win: Window & typeof globalThis, file: FilePreview, purpose: 'copy' | 'save'): Response | undefined {
  if (!file || file.truncated || file.convertedFrom) return undefined
  if (purpose === 'save' && file.base64 && ['pdf', 'image', 'svg'].includes(file.kind)) {
    const bytes = Uint8Array.from(win.atob(file.base64), char => char.charCodeAt(0))
    if (bytes.byteLength === file.size) return new win.Response(bytes, { headers: { 'content-type': file.mime ?? 'application/octet-stream' } })
  }
  if (!['code', 'text', 'markdown', 'html', 'table', 'svg'].includes(file.kind) || typeof file.text !== 'string') return undefined
  const bytes = new win.TextEncoder().encode(file.text)
  if (file.text.includes('\uFFFD') || bytes.length !== file.size) return undefined
  return new win.Response(bytes, { headers: { 'content-type': 'text/plain;charset=utf-8' } })
}

export function installNativeFileMenu(doc: Document): () => void {
  const win = doc.defaultView!
  const bridge = (win as typeof win & { dsBotApp?: NativeApp }).dsBotApp?.openInApp
  const events = new win.AbortController()
  const t = nativeText(doc)
  async function workspace<T>(endpoint: 'workspace-open' | 'workspace-read', payload: WorkspaceTarget & { action?: string }): Promise<T> {
    const response = await win.fetch(new URL('api/bot', doc.baseURI), {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint, payload }), signal: events.signal,
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const packet = await response.json()
    if (packet?.ok !== true) throw new Error(String(packet?.error?.message ?? t('fileMenu.noDesktop')))
    return packet.value as T
  }
  function flowOf(node: Node | null) {
    const element = node instanceof win.Element ? node : node?.parentElement
    const flow = element?.closest(`${nativeChat} [data-bt-flow], .bt-panel:not([data-leaving]) .bt-side-scroll`)
    return flow ? element : undefined
  }
  const stop = installFileMenu(undefined, t as Parameters<typeof installFileMenu>[1], {
    document: doc,
    fileTarget(node) {
      const button = flowOf(node)?.closest<HTMLButtonElement>('button.dsb-file-ref[data-file-ref]')
      const path = normalizeMentionPath(button?.dataset.fileRef ?? '')
      if (!button || !path || (/^[a-z][\w+.-]*:/i.test(path) && !isAbsolutePath(path)) || /^(?:\/\/|\\\\)/.test(path)) return undefined
      const chat = doc.querySelector(nativeChat)
      const side = button.closest(`${nativePanel}[data-view="side"] .bt-side-scroll`)
      const currentBot = activeBotId(doc)
      if (!chat || (!chat.contains(button) && (!side || !currentBot))) return undefined
      const owner = button.closest<HTMLElement>('[data-bt-message-session]')
      const sessionId = owner?.dataset.btMessageSession ?? currentBot
        ?? doc.querySelector<HTMLElement>('.bt-side [data-room-id][aria-current="page"]')?.dataset.roomId
        ?? doc.querySelector<HTMLElement>('.dsb-classic-row[data-active][data-session-id]')?.dataset.sessionId
      return { path, nativeSessionId: sessionId, directory: button.hasAttribute('data-file-dir'),
        current: () => !events.signal.aborted && button.isConnected && doc.querySelector(nativeChat) === chat &&
          (!side || (activeBotId(doc) === currentBot && side.closest(`${nativePanel}[data-view="side"]`) !== null)) &&
          normalizeMentionPath(button.dataset.fileRef ?? '') === path,
        nativePreview: () => button.click(),
      }
    },
    webTarget(node) {
      const anchor = flowOf(node)?.closest<HTMLAnchorElement>('a[href]')
      const url = anchor && normalizeWebLink(anchor.getAttribute('href') ?? '')
      if (!anchor || !url) return undefined
      const parsed = new URL(url)
      if (parsed.hostname === 'bots.local' || parsed.username || parsed.password) return undefined
      return { anchor, url }
    },
    separateWindow: false, // Electron sends all external window opens to the OS browser.
    async openLinkTab(url) {
      if (!await openNativeBrowserTab(doc, url, events.signal)) throw new Error(t('linkMenu.noNativeTab'))
      return t('linkMenu.done.opened')
    },
    async openFile(file, { application, action }) {
      const target = nativeWorkspaceTarget(file)
      const result = application ? await bridge?.open(application, target)
        : await workspace<{ ok?: boolean }>('workspace-open', { ...target, action: action ?? 'open' })
      return result?.ok === true
    },
    ...(bridge ? { async listFileApps(file: FileMenuTarget) {
      try {
        const result = await bridge.list(nativeWorkspaceTarget(file))
        if (file.current?.() === false || !Array.isArray(result?.apps)) return []
        return result.apps.filter(app => typeof app?.id === 'string' && typeof app?.name === 'string')
      } catch { return [] }
    } } : {}),
    async readFile(file, purpose) {
      const preview = await workspace<FilePreview>('workspace-read', nativeWorkspaceTarget(file))
      const response = workspacePreviewBytes(win, preview, purpose)
      if (!response) throw new Error(t(purpose === 'copy' ? 'fileMenu.notWholeText' : 'fileMenu.notWholeFile'))
      return response
    },
  })
  return () => { events.abort(); stop() }
}

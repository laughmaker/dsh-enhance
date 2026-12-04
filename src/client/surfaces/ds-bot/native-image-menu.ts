import { placeMenu } from '../../file-menu.ts'
import { nativeChat, nativePanel, nativeText } from './native-controls.ts'
import type { NativePluginContext } from './native-footer-panels.ts'

interface ReactApi {
  createElement(type: string, props: Record<string, unknown> | null, ...children: unknown[]): unknown
  useState<T>(initial: T): [T, (value: T) => void]
  useEffect(mount: () => () => void, deps: readonly unknown[]): void
}
interface ImageTarget {
  image: HTMLImageElement
  src: string
  copy?: HTMLButtonElement
  save?: HTMLButtonElement
  view?: HTMLButtonElement
  preview: boolean
}
interface MenuState { target: ImageTarget; left: number; top: number }

/** Recognise only host-rendered transcript and workspace-preview images. */
export function nativeImageTarget(doc: Document, node: EventTarget | null): ImageTarget | undefined {
  const win = doc.defaultView!
  if (!(node instanceof win.HTMLImageElement)) return undefined
  const shell = node.matches('.dsb-pv-image') ? node.closest(`${nativePanel} .dsb-pv-image-shell`) : null
  const chat = node.closest(`${nativeChat} [data-bt-flow], ${nativePanel}[data-view="side"] .bt-side-scroll`)
  if (!shell && !chat) return undefined
  if (node.closest('.bt-mark-img, .bt-agent-badge, [aria-hidden="true"]')) return undefined
  const src = node.currentSrc || node.src
  if (!src) return undefined
  const copy = shell?.querySelector<HTMLButtonElement>('.dsb-pv-image-actions button[data-copy-state]') ?? undefined
  const save = shell?.querySelector<HTMLButtonElement>('.dsb-pv-image-actions > button:last-child') ?? undefined
  const view = chat ? node.closest<HTMLButtonElement>('button.dsb-md-img-btn, button.dsb-uimg-btn, button.dsb-timg-btn, button.bt-uimg-btn') ?? undefined : undefined
  return { image: node, src, copy, save, view, preview: !!shell }
}

/** Register the image menu in the host overlay and release its listeners on unload. */
export function registerNativeImageMenu(ctx: NativePluginContext, doc: Document): void {
  const react = ctx.get?.('react') as ReactApi | undefined
  if (!react?.createElement || !react.useState || !react.useEffect || !ctx.slot) return
  const win = doc.defaultView!
  const text = nativeText(doc)
  let current: MenuState | null = null
  let publish: ((value: MenuState | null) => void) | undefined
  let notify: ((value: string) => void) | undefined
  let disposed = false
  const change = (value: MenuState | null) => { current = value; publish?.(value) }
  ctx.effect(() => {
    const onMenu = (event: MouseEvent) => {
      const target = nativeImageTarget(doc, event.target)
      if (!target) { change(null); return }
      event.preventDefault()
      event.stopImmediatePropagation()
      notify?.('')
      change({ target, ...placeMenu(event.clientX, event.clientY, 248, 140, { width: win.innerWidth, height: win.innerHeight }) })
    }
    const dismiss = (event: Event) => {
      if (event.type === 'pointerdown' && (event.target as Element | null)?.closest?.('[data-dsh-image-menu]')) return
      if (event instanceof win.KeyboardEvent) {
        if (!current) return
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          current.target.image.closest<HTMLElement>('button, a[href]')?.focus({ preventScroll: true })
        } else {
          const focused = event.target instanceof win.Element ? event.target : null
          const panel = focused?.closest('[data-dsh-image-menu]')
          if (!panel) return
          if (event.key === 'Tab') { change(null); return }
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
          const items = [...panel.querySelectorAll<HTMLButtonElement>('button')]
          if (items.length === 0) return
          event.preventDefault()
          const index = items.indexOf(focused as HTMLButtonElement)
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
            : (index + items.length + (event.key === 'ArrowUp' ? -1 : 1)) % items.length
          items[next]?.focus({ preventScroll: true })
          return
        }
      }
      change(null)
    }
    doc.addEventListener('contextmenu', onMenu, true)
    doc.addEventListener('pointerdown', dismiss, true)
    doc.addEventListener('keydown', dismiss, true)
    doc.addEventListener('scroll', dismiss, true)
    win.addEventListener('resize', dismiss)
    win.addEventListener('blur', dismiss)
    return () => {
      disposed = true
      doc.removeEventListener('contextmenu', onMenu, true)
      doc.removeEventListener('pointerdown', dismiss, true)
      doc.removeEventListener('keydown', dismiss, true)
      doc.removeEventListener('scroll', dismiss, true)
      win.removeEventListener('resize', dismiss)
      win.removeEventListener('blur', dismiss)
      change(null)
    }
  })
  ctx.slot({ name: 'shell.overlay', id: 'dsh-enhance:image-menu' }, function ImageMenu() {
    const [menu, setMenu] = react.useState<MenuState | null>(current)
    const [message, setMessage] = react.useState('')
    react.useEffect(() => { publish = setMenu; notify = setMessage; return () => { publish = undefined; notify = undefined } }, [])
    react.useEffect(() => {
      if (menu) doc.querySelector<HTMLButtonElement>('[data-dsh-image-menu] button')?.focus({ preventScroll: true })
      return () => {}
    }, [menu])
    react.useEffect(() => {
      if (!message) return () => {}
      const timer = win.setTimeout(() => setMessage(''), 2600)
      return () => win.clearTimeout(timer)
    }, [message])
    const h = react.createElement
    const run = async (action: 'copy' | 'save' | 'view') => {
      const target = menu?.target
      change(null)
      if (!target || !target.image.isConnected || (target.image.currentSrc || target.image.src) !== target.src) return
      const control = action === 'view' ? target.view : target.preview ? target[action] : undefined
      if (control?.isConnected && !control.disabled) { control.click(); return }
      if (action !== 'copy' || target.preview) return
      try {
        const bridge = (win as typeof win & { dsBotApp?: { copyImage?: (base64: string, mime: string) => Promise<{ ok?: boolean }> } }).dsBotApp
        if (!bridge?.copyImage) throw new Error('clipboard unavailable')
        const response = await win.fetch(target.src, { credentials: 'omit' })
        if (!response.ok) throw new Error('image unavailable')
        const blob = await response.blob()
        if (!blob.type.startsWith('image/') || disposed || !target.image.isConnected || (target.image.currentSrc || target.image.src) !== target.src) throw new Error('image changed')
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new win.FileReader()
          reader.onerror = () => reject(reader.error)
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result.split(',')[1] ?? '') : reject(new Error('invalid image'))
          reader.readAsDataURL(blob)
        })
        if (disposed || !target.image.isConnected || (target.image.currentSrc || target.image.src) !== target.src) return
        if (!data || !(await bridge.copyImage(data, blob.type))?.ok) throw new Error('clipboard unavailable')
        if (!disposed) setMessage(text('imageMenu.copied'))
      } catch { if (!disposed) setMessage(text('imageMenu.failed')) }
    }
    const button = (label: string, action: 'copy' | 'save' | 'view') => h('button', { type: 'button', role: 'menuitem', className: 'dsh-file-menu__item', onClick: () => { void run(action) } }, label)
    return h('div', null,
      menu ? h('div', { className: 'dsh-file-menu', role: 'menu', 'data-dsh-image-menu': '', style: { left: `${menu.left}px`, top: `${menu.top}px` } },
        h('div', { className: 'dsh-file-menu__header' }, text('imageMenu.header')),
        ...(menu.target.view ? [button(text('imageMenu.view'), 'view')] : []),
        ...(!menu.target.preview ? [button(text('imageMenu.copy'), 'copy')] : menu.target.copy ? [button(menu.target.copy.textContent?.trim() || text('imageMenu.copy'), 'copy')] : []),
        ...(menu.target.save ? [button(menu.target.save.textContent?.trim() || text('fileMenu.saveAs'), 'save')] : [])) : null,
      message ? h('div', { className: 'dsh-file-menu__toast', role: 'status' }, message) : null)
  })
}

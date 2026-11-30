/** DS Bot's private columns have no public resize API. Own expanded gestures
 * before React sees them, and keep their painted boundaries together. Host
 * rail/hidden modes and browser-panel gestures retain their original behavior.
 */
export const LEFT_MIN = 220
export const DETAILS_MIN = 260
const LEFT_MAX = 420
const DETAILS_MAX = 520
const CHAT_MIN = 420
const RAIL_SNAP = 176
const LEFT_KEY = 'ds-bot-enhance.sidebar-width.v1'
const RIGHT_KEY = 'ds-bot-enhance.details-width.v1'

type Side = 'left' | 'right'
type SavedStyle = { value: string, priority: string, applied: string }
const centerSelector = '[data-bt-center], [class*="_centerCol"]'
const leftGrip = '.bt-leftcol-grip'

export function installPanelWidths(root: Document, onLeftCommit?: (width: number) => void): () => void {
  const win = root.defaultView!
  const preferred: Partial<Record<Side, number>> = {}
  const owned: Record<Side, Map<HTMLElement, Map<string, SavedStyle>>> = { left: new Map(), right: new Map() }
  type Gesture = { side: Side, grip: HTMLElement, id: number, x: number }
  let drag: (Gesture & { element: HTMLElement, width: number, rightWidth: number, previous?: number }) | undefined
  let nativeDrag: (Gesture & { fromRail: boolean }) | undefined
  let railLanding: HTMLElement | undefined
  let replaying = false
  let frame = 0
  let disposed = false
  const key = (side: Side) => side === 'left' ? LEFT_KEY : RIGHT_KEY
  const minimum = (side: Side) => side === 'left' ? LEFT_MIN : DETAILS_MIN
  const maximum = (side: Side) => side === 'left' ? LEFT_MAX : DETAILS_MAX
  for (const side of ['left', 'right'] as const) {
    try {
      const raw = win.localStorage.getItem(key(side))
      const n = raw === null ? NaN : Number(raw)
      if (Number.isFinite(n) && n >= minimum(side) && n <= maximum(side)) preferred[side] = Math.round(n)
    } catch { /* storage can be unavailable */ }
  }
  const save = (side: Side) => {
    try {
      const width = preferred[side]
      if (width === undefined) win.localStorage.removeItem(key(side))
      else win.localStorage.setItem(key(side), String(width))
    } catch { /* geometry still works without persistence */ }
  }
  const isApplied = (element: HTMLElement, property: string, style: SavedStyle) =>
    element.style.getPropertyValue(property) === style.applied && element.style.getPropertyPriority(property) === 'important'
  const put = (side: Side, element: HTMLElement, property: string, value: string) => {
    let properties = owned[side].get(element)
    if (!properties) { properties = new Map(); owned[side].set(element, properties) }
    const previous = properties.get(property)
    if (!previous || !isApplied(element, property, previous)) {
      properties.set(property, {
        value: element.style.getPropertyValue(property), priority: element.style.getPropertyPriority(property), applied: value,
      })
    } else if (previous.applied === value) return
    else previous.applied = value
    element.style.setProperty(property, value, 'important')
  }
  const clear = (side: Side, keep: (element: HTMLElement, property: string) => boolean = () => false) => {
    for (const [element, properties] of owned[side]) {
      for (const [property, original] of properties) {
        if (keep(element, property)) continue
        if (isApplied(element, property, original)) {
          if (original.value) element.style.setProperty(property, original.value, original.priority)
          else element.style.removeProperty(property)
        }
        properties.delete(property)
      }
      if (!properties.size) owned[side].delete(element)
    }
  }
  const leftColumn = () => root.querySelector<HTMLElement>('.bt-leftcol:not([data-leaving])')
  const rightPanel = () => root.querySelector<HTMLElement>('.bt-panel:not([data-leaving])')
  const shellWidth = () => {
    const shell = root.querySelector<HTMLElement>('.dsb-frame[data-surface="agent"] > .dsb-side, [class*="_sidebarCol"]')
    return shell && win.getComputedStyle(shell).position !== 'fixed' ? shell.getBoundingClientRect().width : 0
  }
  const originalWidth = (side: Side, element: HTMLElement | null, property: string) => {
    if (!element) return 0
    const saved = owned[side].get(element)?.get(property)
    const value = saved && isApplied(element, property, saved) ? saved.value : element.style.getPropertyValue(property)
    return value.endsWith('px') ? Number.parseFloat(value) : element.getBoundingClientRect().width
  }
  const bound = (side: Side, value: number, available = maximum(side)) =>
    Math.round(Math.max(minimum(side), Math.min(value, maximum(side), available)))
  const paint = () => {
    if (disposed || nativeDrag) return
    const left = leftColumn()
    const panel = rightPanel()
    const mode = left?.dataset.left
    const expanded = mode === 'open' || mode === 'drawer'
    const details = panel?.dataset.view === 'details' && !panel.hasAttribute('data-overlay')
    const hostLeft = originalWidth('left', left, 'width')
    if (railLanding) {
      if (left === railLanding && mode === 'open') {
        preferred.left = bound('left', hostLeft)
        save('left')
        onLeftCommit?.(preferred.left)
      }
      railLanding = undefined
    }
    const hostRight = originalWidth('right', panel, '--bt-panel-w')
    const available = win.innerWidth - CHAT_MIN
    const shell = shellWidth()
    const heldRight = drag?.side === 'left' ? Math.min(drag.rightWidth, available - LEFT_MIN) : 0
    const rightRoom = details ? Math.max(DETAILS_MIN, heldRight) : panel && !panel.hasAttribute('data-overlay') ? hostRight : 0
    const adjusting = preferred.left !== undefined && expanded || preferred.right !== undefined && details
    const leftWidth = adjusting && mode === 'open'
      ? bound('left', preferred.left ?? hostLeft, available - rightRoom)
      : preferred.left !== undefined && mode === 'drawer' ? bound('left', preferred.left, win.innerWidth) : hostLeft
    const pushed = mode === 'open' ? leftWidth : mode === 'rail' || mode === 'drawer' ? 88 : 0
    const rightWidth = adjusting && details
      ? bound('right', preferred.right ?? hostRight, available - Math.max(shell, pushed))
      : hostRight
    const manageLeft = !!left && expanded && (preferred.left !== undefined || leftWidth !== hostLeft)
    const manageRight = !!panel && details && (preferred.right !== undefined || rightWidth !== hostRight)
    const centers = new Set(root.querySelectorAll<HTMLElement>(centerSelector))
    const panes = new Set(root.querySelectorAll<HTMLElement>('.bt-pane'))
    clear('left', (element, property) => manageLeft && (element === left || panes.has(element) || (
      property === 'margin-left' && mode === 'open' && centers.has(element)
    )))
    clear('right', element => manageRight && (element === panel || centers.has(element)))
    if (manageLeft) {
      put('left', left, 'width', `${leftWidth}px`)
      put('left', left, '--bt-lc-w', `${leftWidth}px`)
      if (mode === 'open') for (const center of centers) put('left', center, 'margin-left', `${Math.max(0, pushed - shell)}px`)
      for (const pane of panes) put('left', pane, 'left', `${pushed}px`)
    }
    if (manageRight) {
      put('right', panel, 'width', `${rightWidth}px`)
      put('right', panel, '--bt-panel-w', `${rightWidth}px`)
      for (const center of centers) put('right', center, 'margin-right', `${rightWidth}px`)
    }
    observer.takeRecords()
    return { left: leftWidth, right: rightWidth }
  }
  const schedule = () => {
    if (disposed || frame) return
    frame = win.requestAnimationFrame(() => { frame = 0; paint() })
  }
  const observer = new win.MutationObserver(schedule)
  const finish = (commit: boolean, keepCapture = false) => {
    const active = drag
    if (!active) return
    drag = undefined
    if (!commit) preferred[active.side] = active.previous
    else {
      save(active.side)
      if (active.side === 'left' && preferred.left !== undefined) onLeftCommit?.(preferred.left)
    }
    if (!keepCapture && active.grip.hasPointerCapture?.(active.id)) active.grip.releasePointerCapture(active.id)
    root.documentElement.removeAttribute('data-ds-enhance-resizing')
    paint()
  }
  const onDown = (event: PointerEvent) => {
    if (replaying || drag || nativeDrag || event.button !== 0 || !(event.target instanceof win.Element)) return
    const grip = event.target.closest<HTMLElement>(`${leftGrip}, .bt-panel-grip`)
    if (!grip) return
    const side: Side = grip.matches(leftGrip) ? 'left' : 'right'
    const element = side === 'left' ? leftColumn() : rightPanel()
    if (!element?.contains(grip)) return
    const gesture = { side, grip, id: event.pointerId, x: event.clientX }
    if (side === 'left' ? !['open', 'drawer'].includes(element.dataset.left ?? '') : element.dataset.view !== 'details' || element.hasAttribute('data-overlay')) {
      nativeDrag = { ...gesture, fromRail: side === 'left' && element.dataset.left === 'rail' }
      return
    }
    event.preventDefault()
    event.stopImmediatePropagation()
    drag = {
      ...gesture, element, width: element.getBoundingClientRect().width,
      rightWidth: rightPanel()?.getBoundingClientRect().width ?? 0, previous: preferred[side],
    }
    root.documentElement.setAttribute('data-ds-enhance-resizing', '')
    grip.setPointerCapture?.(event.pointerId)
  }
  const handOffFold = (active: Gesture, event: PointerEvent) => {
    // The host captures and registers its move/up listeners on the same grip.
    // Keep the real pointer capture and remove our inset before forwarding.
    nativeDrag = { ...active, fromRail: false }
    finish(false, true)
    clear('left')
    const init = {
      bubbles: true, cancelable: true, button: 0, pointerId: event.pointerId,
      pointerType: event.pointerType, isPrimary: event.isPrimary, clientX: event.clientX, clientY: event.clientY,
    }
    replaying = true
    try {
      active.grip.dispatchEvent(new win.PointerEvent('pointerdown', { ...init, buttons: 1 }))
      active.grip.dispatchEvent(new win.PointerEvent(event.type, { ...init, buttons: event.buttons }))
    } finally { replaying = false }
    if (event.type === 'pointerup') { nativeDrag = undefined; schedule() }
  }
  const track = (event: PointerEvent) => {
    const active = drag!
    if (active.side === 'left' && event.clientX < RAIL_SNAP) return handOffFold(active, event)
    if (!active.element.isConnected || active.element.hasAttribute('data-leaving')) return finish(false)
    const direction = active.side === 'left' ? 1 : -1
    preferred[active.side] = bound(active.side, active.width + (event.clientX - active.x) * direction)
    const painted = paint()
    if (painted) preferred[active.side] = painted[active.side]
  }
  const onMove = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return
    if (event.buttons === 0) { finish(true); return }
    event.stopImmediatePropagation()
    track(event)
  }
  const onUp = (event: PointerEvent) => {
    if (replaying) return
    if (drag?.id === event.pointerId) { event.stopImmediatePropagation(); track(event); finish(true) }
    else if (nativeDrag?.id === event.pointerId) {
      const { fromRail, grip, x } = nativeDrag
      if (fromRail && event.clientX >= RAIL_SNAP && event.clientX !== x) railLanding = grip.parentElement ?? undefined
      nativeDrag = undefined
      // Native handlers run after document capture and commit the new mode.
      schedule()
    }
  }
  const onCancel = (event: Event) => {
    if (event.type !== 'blur' && (event as PointerEvent).pointerId !== (drag ?? nativeDrag)?.id) return
    if (drag) finish(false)
    else { nativeDrag = undefined; railLanding = undefined; schedule() }
  }
  const style = root.createElement('style')
  style.dataset.plugin = 'ds-bot-enhance-widths'
  style.textContent = `[data-ds-enhance-resizing] :is(.bt-leftcol,.bt-panel,${centerSelector}){transition:none!important}
    [data-ds-enhance-resizing] *{cursor:col-resize!important;user-select:none!important}`
  root.head.appendChild(style)
  root.addEventListener('pointerdown', onDown, true)
  root.addEventListener('pointermove', onMove, true)
  root.addEventListener('pointerup', onUp, true)
  root.addEventListener('pointercancel', onCancel, true)
  root.addEventListener('lostpointercapture', onCancel, true)
  win.addEventListener('blur', onCancel)
  win.addEventListener('resize', schedule)
  observer.observe(root.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'data-left', 'data-view', 'data-overlay', 'data-leaving'] })
  paint()
  if (preferred.left !== undefined) onLeftCommit?.(preferred.left)
  return () => {
    disposed = true
    finish(false)
    observer.disconnect()
    win.cancelAnimationFrame(frame)
    root.removeEventListener('pointerdown', onDown, true)
    root.removeEventListener('pointermove', onMove, true)
    root.removeEventListener('pointerup', onUp, true)
    root.removeEventListener('pointercancel', onCancel, true)
    root.removeEventListener('lostpointercapture', onCancel, true)
    win.removeEventListener('blur', onCancel)
    win.removeEventListener('resize', schedule)
    clear('left'); clear('right'); style.remove()
  }
}

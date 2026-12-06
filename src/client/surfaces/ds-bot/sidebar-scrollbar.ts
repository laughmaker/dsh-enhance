/** Align the host's native scrollport to the visible sidebar edge. */
export function installSidebarScrollbar(doc: Document): () => void {
  const win = doc.defaultView!
  const variable = '--ds-sidebar-scroll-margin'
  let column: HTMLElement | null = null
  let side: HTMLElement | null = null
  let list: HTMLElement | null = null
  let original = ''
  let priority = ''
  let applied = ''
  let frame = 0
  let disposed = false

  function clear() {
    if (side && applied && side.style.getPropertyValue(variable) === applied) {
      if (original) side.style.setProperty(variable, original, priority)
      else side.style.removeProperty(variable)
    }
    applied = ''
  }

  const resize = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(() => schedule()) : undefined
  // The native left column is a direct body portal. Ignore streamed chat and
  // roster row mutations; only its root or direct structural children matter.
  const structure = new win.MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node instanceof win.Element && node.matches('.bt-leftcol')))) schedule()
  })
  const geometry = new win.MutationObserver(() => schedule())

  function schedule() {
    if (!disposed && !frame) frame = win.requestAnimationFrame(update)
  }

  function update() {
    frame = 0
    const nextColumn = doc.querySelector<HTMLElement>('.bt-leftcol:not([data-leaving])')
    const nextSide = nextColumn?.querySelector<HTMLElement>(':scope > .bt-side') ?? null
    const nextList = nextSide?.querySelector<HTMLElement>(':scope > .bt-list') ?? null
    if (column !== nextColumn || side !== nextSide || list !== nextList) {
      clear()
      resize?.disconnect()
      geometry.disconnect()
      column = nextColumn
      side = nextSide
      list = nextList
      original = side?.style.getPropertyValue(variable) ?? ''
      priority = side?.style.getPropertyPriority(variable) ?? ''
      if (column) { resize?.observe(column); geometry.observe(column, { childList: true, attributes: true, attributeFilter: ['style', 'class', 'data-left', 'data-folding', 'data-leaving'] }) }
      if (side) { resize?.observe(side); geometry.observe(side, { childList: true, attributes: true, attributeFilter: ['style', 'class'] }) }
      if (list) resize?.observe(list)
    }
    if (!column || !side || !list || side.classList.contains('bt-rail') || !['open', 'drawer'].includes(column.dataset.left ?? '')) {
      clear()
      return
    }
    const col = column.getBoundingClientRect()
    const box = side.getBoundingClientRect()
    const style = win.getComputedStyle(side)
    const border = win.getComputedStyle(column)
    const contentRight = box.right - (parseFloat(style.paddingRight) || 0) - (parseFloat(style.borderRightWidth) || 0)
    // Align the painted thumb with the inner edge of the sidebar border.
    const target = col.right - (parseFloat(border.borderRightWidth) || 0)
    const value = `${Math.round((contentRight - target) * 100) / 100}px`
    const current = side.style.getPropertyValue(variable)
    if (current !== value) {
      if (applied && current !== applied) {
        original = current
        priority = side.style.getPropertyPriority(variable)
      }
      side.style.setProperty(variable, value)
      applied = value
    }
  }

  structure.observe(doc.body, { childList: true })
  win.addEventListener('resize', schedule)
  update()
  return () => {
    disposed = true
    if (frame) win.cancelAnimationFrame(frame)
    structure.disconnect()
    geometry.disconnect()
    resize?.disconnect()
    win.removeEventListener('resize', schedule)
    clear()
  }
}

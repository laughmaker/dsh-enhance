/** Place the expanded host toolbar 10px inside the measured sidebar edge. */
export function installSidebarToolbar(doc: Document): () => void {
  const win = doc.defaultView!
  const variable = '--ds-sidebar-toolbar-shift'
  let column: HTMLElement | null = null
  let side: HTMLElement | null = null
  let row: HTMLElement | null = null
  let original = ''
  let priority = ''
  let applied = ''
  let frame = 0
  let disposed = false
  function clear() {
    if (row && applied && row.style.getPropertyValue(variable) === applied) {
      if (original) row.style.setProperty(variable, original, priority)
      else row.style.removeProperty(variable)
    }
    applied = ''
  }
  const resize = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(schedule) : undefined
  const structure = new win.MutationObserver(records => {
    if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node =>
      node instanceof win.Element && node.matches('.bt-leftcol')))) schedule()
  })
  const geometry = new win.MutationObserver(schedule)
  function schedule() { if (!disposed && !frame) frame = win.requestAnimationFrame(update) }
  function update() {
    frame = 0
    const nextColumn = doc.querySelector<HTMLElement>('.bt-leftcol:not([data-leaving])')
    const nextSide = nextColumn?.querySelector<HTMLElement>(':scope > .bt-side') ?? null
    const nextRow = nextSide?.querySelector<HTMLElement>(':scope > .bt-side-top') ?? null
    if (column !== nextColumn || side !== nextSide || row !== nextRow) {
      clear()
      resize?.disconnect()
      geometry.disconnect()
      column = nextColumn
      side = nextSide
      row = nextRow
      original = row?.style.getPropertyValue(variable) ?? ''
      priority = row?.style.getPropertyPriority(variable) ?? ''
      if (column) { resize?.observe(column); geometry.observe(column, { childList: true, attributes: true, attributeFilter: ['style', 'class', 'data-left', 'data-folding', 'data-leaving'] }) }
      if (side) { resize?.observe(side); geometry.observe(side, { childList: true, attributes: true, attributeFilter: ['style', 'class'] }) }
      if (row) { resize?.observe(row); geometry.observe(row, { childList: true }) }
    }
    if (!column || !row || !side || side.classList.contains('bt-rail') || !['open', 'drawer'].includes(column.dataset.left ?? '')) { clear(); return }
    const buttons = [...row.querySelectorAll<HTMLElement>(':scope > button:not(.bt-side-collapse)')]
      .filter(button => button.getClientRects().length > 0)
    const last = buttons.at(-1)
    if (!last) { clear(); return }
    const edge = column.getBoundingClientRect().right
    const end = last.getBoundingClientRect().right
    if (!edge || !end) return
    const shift = parseFloat(win.getComputedStyle(row).getPropertyValue(variable)) || 0
    const next = Math.round((shift + edge - 10 - end) * 100) / 100
    const value = `${next}px`
    if (row.style.getPropertyValue(variable) !== value) {
      if (applied && row.style.getPropertyValue(variable) !== applied) {
        original = row.style.getPropertyValue(variable)
        priority = row.style.getPropertyPriority(variable)
      }
      row.style.setProperty(variable, value)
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

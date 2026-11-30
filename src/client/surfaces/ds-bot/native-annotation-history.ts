import { parseAnnotationEntries, type AnnotationEntry } from '../../annotation-display.ts'
import { nativeText, nativeChat } from './native-controls.ts'

const historyScope = `${nativeChat} [data-bt-flow], .bt-panel[data-view="side"] .bt-side-scroll`
const bubbleSelector = '.bt-ubody, .dsb-dsh-user-bubble, .bt-ububble > .bt-umasked, .bt-ububble > .bt-fold-body > .bt-umasked, .bt-side-q'
const projected = 'data-ds-annotation-print'

function annotationNode(doc: Document, entry: AnnotationEntry): HTMLElement {
  const t = nativeText(doc)
  const span = (suffix: string, text = '') => {
    const element = doc.createElement('span')
    element.className = suffix ? `dsh-enhance-anno__${suffix}` : 'dsh-enhance-anno'
    element.textContent = text
    return element
  }
  const group = span('')
  const label = span('label', t('anno.quote'))
  label.classList.add('dsh-enhance-anno__label--quote')
  const gutter = span('gutter')
  gutter.setAttribute('aria-hidden', 'true')
  group.append(span('number', `${entry.number}.`), label, gutter, span('quote', entry.quote.join('\n')))
  if (entry.comment) {
    const block = span('comment-block')
    const caption = span('label', t('anno.comment'))
    caption.classList.add('dsh-enhance-anno__label--comment')
    block.append(caption, span('comment', entry.comment.join('\n')))
    group.append(block)
  }
  return group
}

interface Print {
  source: HTMLElement
  view: HTMLElement
  wire: string
}

/** Project only plain text runs. Keep the host's nodes and native copy actions in place. */
export function installNativeAnnotationHistory(doc: Document): () => void {
  const win = doc.defaultView!
  const prints = new Map<HTMLElement, Print>()
  function clear(key: HTMLElement, print: Print) {
    print.view.remove()
    print.source.removeAttribute(projected)
    prints.delete(key)
  }
  function update(bubble: HTMLElement) {
    if (!bubble.isConnected || !bubble.closest(historyScope)) return
    const source = bubble.querySelector<HTMLElement>(':scope > .bt-fold-body') ?? bubble
    const previous = prints.get(bubble)
    const nodes = [...source.childNodes].filter(node => node !== previous?.view)
    // The adjacent fold control belongs to the host. Rich file/mention and secret controls keep their native renderer.
    const content = nodes.filter(node => !(node instanceof win.Element && node.matches('[data-text-interaction-exclude]')))
    const wire = content.every(node => node.nodeType === win.Node.TEXT_NODE)
      ? content.map(node => node.textContent).join('') : ''
    if (previous?.wire === wire && previous.source === source && previous.view.parentElement === source) return
    if (previous) clear(bubble, previous)
    if (!wire.includes('1. Selected text:') || bubble.hasAttribute('data-folded')) return
    const entries = parseAnnotationEntries(wire)
    if (!entries.length) return
    const view = doc.createElement('span')
    view.className = 'ds-annotation-print'
    view.setAttribute('aria-hidden', 'true')
    let offset = 0
    for (const entry of entries) {
      view.append(wire.slice(offset, entry.start).replace(/\n$/, ''), annotationNode(doc, entry))
      offset = entry.end
    }
    view.append(wire.slice(offset))
    source.setAttribute(projected, '')
    source.append(view)
    prints.set(bubble, { source, view, wire })
  }
  function collect(node: Element, candidates: Set<HTMLElement>) {
    const owner = node.closest<HTMLElement>(bubbleSelector)
    if (owner) candidates.add(owner)
    for (const candidate of node.querySelectorAll<HTMLElement>(bubbleSelector)) candidates.add(candidate)
  }
  const observer = new win.MutationObserver(records => {
    const candidates = new Set<HTMLElement>()
    for (const record of records) {
      const target = record.target instanceof win.Element ? record.target : record.target.parentElement
      if (target?.closest('.ds-annotation-print')) continue
      const owner = target?.closest<HTMLElement>(bubbleSelector)
      if (owner) candidates.add(owner)
      for (const node of record.addedNodes) if (node instanceof win.Element && !node.matches('.ds-annotation-print')) collect(node, candidates)
    }
    for (const key of candidates) update(key)
    for (const [key, print] of prints) if (!key.isConnected) clear(key, print)
  })
  observer.observe(doc.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-folded'] })
  for (const bubble of doc.querySelectorAll<HTMLElement>(bubbleSelector)) update(bubble)
  function copy(event: ClipboardEvent) {
    const selection = doc.getSelection()
    if (!selection || selection.isCollapsed || !event.clipboardData) return
    for (const { view, wire } of prints.values()) {
      // Whole-bubble selection uses the stored spelling. A partial selection copies the selected visible part.
      if (!selection.containsNode(view, false)) continue
      const range = selection.getRangeAt(0)
      if (!view.parentElement?.contains(range.commonAncestorContainer)) continue
      event.clipboardData.setData('text/plain', wire)
      event.preventDefault()
      return
    }
  }
  doc.addEventListener('copy', copy, true)
  return () => {
    observer.disconnect()
    doc.removeEventListener('copy', copy, true)
    for (const [key, print] of prints) clear(key, print)
  }
}

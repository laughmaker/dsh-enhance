import { annotationsPrompt, type Annotation } from '../../annotations.ts'
import { badgeGlyph } from '../../anchors.ts'
import { placeMenu } from '../../file-menu.ts'
import { placeToolbar } from '../../selection.ts'
import { annotationGlyph } from './native-annotation-icons.ts'
import { activeBotId, nativeChat, nativeInput, nativeSource, nativeText, openNativeSideDraft, writeNativeInput } from './native-controls.ts'

const sendSelector = 'button.dsb-send'
const hostAnnotate = '.dsb-selection-host .bt-quote-annotate'

interface DraftAnnotation extends Annotation {
  range: Range
  sourceText: string
  recover?: () => Range | null
}

function rangeOf(chat: Element, item: DraftAnnotation): Range | null {
  const range = item.range
  if (chat.contains(range.startContainer) && chat.contains(range.endContainer) && range.toString() === item.sourceText) return range
  return item.recover?.() ?? null
}
function sameRange(first: Range, second: Range): boolean {
  return first.startContainer === second.startContainer && first.endContainer === second.endContainer
    && first.startOffset === second.startOffset && first.endOffset === second.endOffset
}

const messageRow = '[data-bt-message-session][data-bt-message-role]'

function rememberLocation(doc: Document, chat: Element, range: Range): (() => Range | null) | undefined {
  const node = range.startContainer
  const row = (node.nodeType === 1 ? node as Element : node.parentElement)?.closest(messageRow)
  if (!row || !row.contains(range.endContainer) || (!row.hasAttribute('data-bt-message-id') && !row.hasAttribute('data-bt-message-turn'))) return
  const keys = ['data-bt-message-session', 'data-bt-message-role', 'data-bt-message-id', 'data-bt-message-turn']
  const values = keys.map(key => row.getAttribute(key))
  const prefix = doc.createRange()
  prefix.selectNodeContents(row)
  prefix.setEnd(node, range.startOffset)
  const start = prefix.toString().length
  const text = range.toString()
  return () => {
    const matching = [...chat.querySelectorAll(messageRow)].filter(candidate => keys.every((key, index) => candidate.getAttribute(key) === values[index]))
    const target = matching.length === 1 ? matching[0] : row.isConnected ? row : null
    if (!target || target.textContent?.slice(start, start + text.length) !== text) return null
    const walker = doc.createTreeWalker(target, doc.defaultView!.NodeFilter.SHOW_TEXT)
    const result = doc.createRange()
    let index = 0
    let found = false
    for (let part = walker.nextNode(); part; part = walker.nextNode()) {
      const length = part.textContent?.length ?? 0
      if (!found && index + length > start) { result.setStart(part, start - index); found = true }
      if (found && index + length >= start + text.length) { result.setEnd(part, start + text.length - index); return result }
      index += length
    }
    return null
  }
}

export function installNativeAnnotations(doc: Document, enterToSend: () => boolean | undefined = () => undefined): () => void {
  const win = doc.defaultView!
  const events = new win.AbortController()
  const on = { signal: events.signal }
  const t = nativeText(doc)
  const tray = doc.createElement('div')
  tray.className = 'ds-annotation-tray dsh-enhance-tray'
  tray.setAttribute('data-text-interaction-exclude', '')
  const pill = doc.createElement('div')
  pill.className = 'dsh-enhance-tray__pill'
  tray.append(pill)
  const list = doc.createElement('ul')
  list.className = 'dsh-enhance-tray__list'
  list.setAttribute('data-text-interaction-exclude', '')
  list.setAttribute('role', 'list')
  let listTimer = 0
  const chip = button('', () => setList(!list.isConnected), 'dsh-enhance-tray__chip')
  chip.title = t('tray.hint')
  const glyph = doc.createElement('span')
  glyph.className = 'dsh-enhance-tray__glyph'
  glyph.innerHTML = annotationGlyph('note')
  const count = doc.createElement('span')
  count.className = 'dsh-enhance-tray__label'
  chip.append(glyph, count)
  const divider = doc.createElement('span')
  divider.className = 'dsh-enhance-tray__divider'
  divider.setAttribute('aria-hidden', 'true')
  pill.append(chip, divider, iconButton(t('tray.clearAll'), 'trash', () => {
    closeDialog()
    annotations = []
    render()
    input?.focus()
  }, 'dsh-enhance-tray__clear'))
  const extraSend = doc.createElement('button')
  extraSend.type = 'button'
  extraSend.className = 'dsb-send ds-annotation-send'
  let input: HTMLTextAreaElement | null = null
  let chat: HTMLElement | null = null
  let annotations: DraftAnnotation[] = []
  let sequence = 0
  let dialog: HTMLElement | null = null
  let sideRequest: AbortController | undefined
  let focusBack: HTMLElement | null = null
  let frame = 0
  let composing = false
  let compositionEnd = -Infinity
  let sending = false
  let replay = false
  let restoreDraft: (() => void) | undefined
  const pins = doc.createElement('div')
  pins.className = 'ds-annotation-pins'
  const highlights = win.CSS?.highlights
  const highlightName = 'ds-enhance-annotated'
  const editingHighlightName = 'ds-enhance-editing'
  let editingHighlight: Highlight | undefined
  let previewRange: Range | undefined
  let draftRanges: Range[] = []

  function current(owner: Element, field?: HTMLTextAreaElement | null) {
    return owner === doc.querySelector(nativeChat) && (!field || owner.querySelector(nativeInput) === field)
  }

  function closeDialog(restore = false) {
    if (!dialog) return
    clearPreview()
    sideRequest?.abort()
    sideRequest = undefined
    dialog.remove()
    dialog = null
    if (restore) {
      if (focusBack?.isConnected) focusBack.focus()
      else input?.focus()
    }
    focusBack = null
  }

  function button(label: string, action: () => void, className = ''): HTMLButtonElement {
    const element = doc.createElement('button')
    element.className = className
    element.type = 'button'
    element.textContent = label
    element.onclick = action
    return element
  }

  function iconButton(label: string, icon: Parameters<typeof annotationGlyph>[0], action: () => void, className: string) {
    const element = button('', action, className)
    element.setAttribute('aria-label', label)
    element.title = label
    element.innerHTML = annotationGlyph(icon)
    return element
  }

  function excerpt(text: string, limit: number) {
    const flat = text.replace(/\s+/g, ' ').trim()
    return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat
  }

  function paintDraftHighlights() {
    if (!highlights || !win.Highlight) return
    // A saved passage takes the blue preview color while being edited. Painting
    // both translucent layers on the same range would turn that color grey.
    const active = previewRange
    const unpreviewed = active ? draftRanges.filter(range => !sameRange(range, active)) : draftRanges
    if (unpreviewed.length) highlights.set(highlightName, new win.Highlight(...unpreviewed))
    else highlights.delete(highlightName)
  }

  function showHighlight(range: Range) {
    if (!highlights || !win.Highlight) return
    previewRange = range
    editingHighlight = new win.Highlight(range)
    highlights.set(editingHighlightName, editingHighlight)
    if (draftRanges.length) paintDraftHighlights()
  }

  function clearPreview() {
    if (!editingHighlight) return
    if (highlights?.get(editingHighlightName) === editingHighlight) highlights.delete(editingHighlightName)
    editingHighlight = undefined
    previewRange = undefined
    if (draftRanges.length) paintDraftHighlights()
  }

  function selection(): { range: Range, passage: string } | null {
    const selected = doc.getSelection()
    if (!chat || !input || input.disabled || !selected || selected.isCollapsed || selected.rangeCount !== 1) return null
    const range = selected.getRangeAt(0)
    const source = (node: Node) => (node instanceof win.Element ? node : node.parentElement)?.closest(nativeSource)
    const first = source(range.startContainer)
    const last = source(range.endContainer)
    if (!first || !last || !chat.contains(first) || !chat.contains(last)) return null
    const common = range.commonAncestorContainer
    const container = common instanceof win.Element ? common : common.parentElement
    const excluded = '[data-text-interaction-exclude], .dsb-secret'
    if (!container || container.closest(excluded) || [...container.querySelectorAll(excluded)].some(node => range.intersectsNode(node))) return null
    // Browser selection preserves rendered block breaks. Read it before focusing the note.
    const passage = selected.toString().trim()
    return passage ? { range: range.cloneRange(), passage } : null
  }

  function edit(range: Range, passage: string, index = -1, trigger = doc.activeElement as HTMLElement | null) {
    if (!chat || !input || input.disabled || !current(chat, input)) return
    const owner = chat
    const field = input
    closeDialog()
    showHighlight(range)
    // Preserve the cloned range before dismissing the host selection toolbar.
    doc.getSelection()?.removeAllRanges()
    focusBack = trigger
    const creating = index === -1
    const anchored = !creating && !!trigger?.classList.contains('dsh-enhance-badge')
    const popup = doc.createElement('div')
    dialog = popup
    popup.className = `ds-annotation-editor ${creating ? 'dsh-enhance-popover' : 'dsh-enhance-edit'}${anchored ? ' dsh-enhance-edit--anchored' : ''}`
    popup.setAttribute('role', 'dialog')
    popup.setAttribute('aria-label', t(creating ? 'toolbar.label' : 'tray.edit'))
    popup.setAttribute('data-text-interaction-exclude', '')
    const quote = doc.createElement('span')
    quote.className = creating ? 'dsh-enhance-popover__quote' : 'dsh-enhance-edit__label'
    quote.title = passage
    quote.textContent = excerpt(passage, creating ? 140 : 120)
    const note = doc.createElement('textarea')
    note.className = creating ? 'dsh-enhance-popover__input' : 'dsh-enhance-edit__field'
    note.rows = creating ? 1 : 3
    note.value = annotations[index]?.note ?? ''
    note.placeholder = t('toolbar.placeholder')
    note.setAttribute('aria-label', note.placeholder)
    const fieldRow = doc.createElement('div')
    fieldRow.className = creating ? 'dsh-enhance-popover__field' : 'dsh-enhance-edit__body'
    const alert = doc.createElement('small')
    alert.className = 'ds-annotation-status'
    alert.setAttribute('role', 'status')
    const confirm = () => {
      if (!current(owner, field) || field.disabled) return closeDialog()
      const previous = annotations[index]
      const item = { id: previous?.id ?? String(++sequence), range, passage, note: note.value.trim(),
        sourceText: previous?.sourceText ?? range.toString(), recover: previous?.recover ?? rememberLocation(doc, owner, range) }
      if (index === -1) annotations.push(item)
      else annotations[index] = item
      doc.getSelection()?.removeAllRanges()
      closeDialog()
      field.focus()
      render(true)
    }
    const check = iconButton(t(creating ? 'toolbar.confirm' : 'tray.save'), creating ? 'add' : 'save', confirm,
      creating ? 'dsh-enhance-popover__confirm' : 'dsh-enhance-edit__confirm')
    fieldRow.append(note, check)
    if (creating) {
      check.title = t('toolbar.confirmHint')
      const footer = doc.createElement('div')
      footer.className = 'dsh-enhance-popover__footer'
      footer.append(quote)
      if (activeBotId(doc)) {
        const side = button(t('toolbar.sideChat'), () => {
          side.disabled = true
          side.textContent = t('toolbar.sideChat.busy')
          const wire = annotationsPrompt([{ id: 'side', passage, note: note.value.trim() }])
          const request = sideRequest = new win.AbortController()
          void openNativeSideDraft(doc, owner, wire, request.signal).catch(() => false).then(opened => {
            if (dialog !== popup) return
            if (opened) closeDialog()
            else {
              alert.textContent = t('error.sideChat', { message: doc.documentElement.lang.startsWith('zh') ? '当前窗口的侧边对话不可用' : 'Side chat is unavailable in this window' })
              side.textContent = t('toolbar.sideChat')
              side.disabled = false
            }
          })
        }, 'dsh-enhance-popover__link')
        side.title = t('toolbar.sideChat.hint')
        footer.append(side)
      }
      popup.append(fieldRow, footer, alert)
    } else {
      const head = doc.createElement('div')
      head.className = 'dsh-enhance-edit__head'
      head.title = passage
      const trash = iconButton(t('tray.remove'), 'trash', () => { closeDialog(true); remove(index) }, 'dsh-enhance-edit__delete')
      trash.onpointerdown = event => event.stopPropagation()
      head.append(quote, trash)
      popup.append(head, fieldRow)
      let drag: { x: number; y: number; left: number; top: number } | undefined
      head.onpointerdown = event => {
        if (event.button !== 0) return
        const box = popup.getBoundingClientRect()
        drag = { x: event.clientX, y: event.clientY, left: box.left, top: box.top }
        head.setPointerCapture?.(event.pointerId)
      }
      head.onpointermove = event => {
        if (!drag) return
        const placed = placeMenu(drag.left + event.clientX - drag.x, drag.top + event.clientY - drag.y,
          popup.offsetWidth, popup.offsetHeight, { width: win.innerWidth, height: win.innerHeight })
        popup.style.transform = 'none'
        popup.style.left = `${placed.left}px`
        popup.style.top = `${placed.top}px`
      }
      head.onpointerup = head.onpointercancel = head.onlostpointercapture = () => { drag = undefined }
    }
    doc.body.append(popup)
    const resizeNote = () => {
      note.style.height = 'auto'
      note.style.height = `${note.scrollHeight}px`
    }
    resizeNote()
    note.oninput = resizeNote
    const viewport = { width: win.innerWidth, height: win.innerHeight }
    if (creating) {
      const rects = [...(range.getClientRects?.() ?? [])].filter(rect => rect.width > 0 && rect.height > 0)
      const anchor = rects.at(-1) ?? range.getBoundingClientRect?.() ?? field.getBoundingClientRect()
      const placed = placeToolbar(anchor, popup.offsetWidth, popup.offsetHeight, 8, viewport)
      popup.style.left = `${Math.round(placed.left)}px`
      popup.style.top = `${Math.round(placed.top)}px`
    } else if (anchored && trigger) {
      const anchor = trigger.getBoundingClientRect()
      const left = Math.min(Math.max(8, anchor.left), Math.max(8, viewport.width - popup.offsetWidth - 8))
      const below = anchor.bottom + 7
      const top = below + popup.offsetHeight <= viewport.height - 8 ? below : Math.max(8, anchor.top - popup.offsetHeight - 7)
      popup.style.left = `${Math.round(left)}px`
      popup.style.top = `${Math.round(top)}px`
    }
    popup.onkeydown = event => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey && event.target === note)) {
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') closeDialog(true)
        else confirm()
      }
    }
    popup.oncopy = event => {
      if (doc.activeElement === note && note.selectionStart !== note.selectionEnd) return
      if (!event.clipboardData) return
      event.clipboardData.setData('text/plain', passage)
      event.preventDefault()
    }
    note.focus({ preventScroll: true })
    note.setSelectionRange(note.value.length, note.value.length)
  }

  function remove(index: number) {
    annotations.splice(index, 1)
    render(true)
  }

  function refreshPins() {
    const owner = chat
    if (!owner || !annotations.length) {
      draftRanges = []
      paintDraftHighlights()
      pins.remove()
      return
    }
    const visible = annotations.flatMap((item, index) => {
      const range = rangeOf(owner, item)
      if (!range) return []
      const rect = [...(range.getClientRects?.() ?? [])].filter(box => box.width > 0 && box.height > 0).at(-1)
      if (!rect || rect.bottom < 0 || rect.right < 0 || rect.left > win.innerWidth || rect.top > win.innerHeight) return []
      return [{ item, index, range, rect }]
    })
    draftRanges = visible.map(({ range }) => range)
    paintDraftHighlights()
    const scroll = owner.querySelector<HTMLElement>('[data-bt-scroll]')?.getBoundingClientRect()
    pins.replaceChildren(...visible.flatMap(({ item, index, range, rect }) => {
      if (scroll && (rect.top < scroll.top || rect.bottom > scroll.bottom)) return []
      const pin = button('', () => edit(range, item.passage, index, pin), 'dsh-enhance-badge')
      pin.title = `${index + 1}. ${item.note || item.passage}`
      pin.setAttribute('aria-label', pin.title)
      pin.setAttribute('data-text-interaction-exclude', '')
      pin.innerHTML = badgeGlyph(index + 1)
      pin.style.left = `${Math.min(rect.right, win.innerWidth - 26)}px`
      pin.style.top = `${Math.max(0, rect.top - 17)}px`
      return [pin]
    }))
    if (!pins.isConnected) doc.body.append(pins)
  }

  function placeList() {
    const anchor = pill.getBoundingClientRect()
    const left = Math.min(Math.max(8, anchor.left), Math.max(8, win.innerWidth - list.offsetWidth - 8))
    const above = anchor.top - 7 - list.offsetHeight >= 8
    list.style.left = `${Math.round(left)}px`
    list.style.bottom = above ? `${Math.round(win.innerHeight - anchor.top + 7)}px` : ''
    list.style.top = above ? '' : `${Math.round(anchor.bottom + 7)}px`
  }

  function setList(open: boolean) {
    win.clearTimeout(listTimer)
    chip.setAttribute('aria-expanded', String(open))
    if (open) {
      if (!list.isConnected) doc.body.append(list)
      placeList()
    } else {
      list.remove()
      if (!dialog) clearPreview()
    }
  }

  for (const surface of [pill, list]) {
    surface.addEventListener('pointerenter', () => {
      win.clearTimeout(listTimer)
      if (!list.isConnected && surface === pill && !dialog) setList(true)
    }, on)
    surface.addEventListener('pointerleave', () => {
      win.clearTimeout(listTimer)
      listTimer = win.setTimeout(() => setList(false), 180)
    }, on)
  }

  function render(keepList = false) {
    if (!keepList || !annotations.length) setList(false)
    if (!input || !annotations.length) { tray.remove(); extraSend.remove(); refreshPins(); return }
    count.textContent = t('tray.count', { count: annotations.length })
    const rows = annotations.map((item, index) => {
      const row = doc.createElement('li')
      row.className = 'dsh-enhance-tray__item'
      const locate = () => chat ? rangeOf(chat, item) : null
      const jump = button('', () => {
        const node = locate()?.startContainer
        const target = node instanceof win.Element ? node : node?.parentElement
        if (target?.isConnected) target.scrollIntoView?.({ block: 'center' })
      }, 'dsh-enhance-tray__row')
      jump.setAttribute('aria-label', t('tray.reveal'))
      const ordinal = doc.createElement('span')
      ordinal.className = 'dsh-enhance-tray__index'
      ordinal.textContent = String(index + 1)
      ordinal.setAttribute('aria-hidden', 'true')
      const body = doc.createElement('span')
      body.className = 'dsh-enhance-tray__text'
      const note = doc.createElement('span')
      note.className = 'dsh-enhance-tray__note'
      note.textContent = item.note || t('tray.noNote')
      const passage = doc.createElement('span')
      passage.className = 'dsh-enhance-tray__passage'
      passage.textContent = excerpt(item.passage, 120)
      body.append(note, passage)
      jump.append(ordinal, body)
      const actions = doc.createElement('span')
      actions.className = 'dsh-enhance-tray__actions'
      const editButton = iconButton(t('tray.edit'), 'edit', () => edit(locate() ?? item.range, item.passage, index, editButton), 'dsh-enhance-tray__icon')
      actions.append(editButton, iconButton(t('tray.remove'), 'trash', () => remove(index), 'dsh-enhance-tray__icon'))
      row.onpointerenter = () => { const range = locate(); if (!dialog && range) showHighlight(range) }
      row.onpointerleave = () => { if (!dialog) clearPreview() }
      row.append(jump, actions)
      return row
    })
    list.replaceChildren(...rows)
    const composer = input.closest('[data-bt-composer]')
    if (composer && tray.parentElement !== composer) composer.prepend(tray)
    if (list.isConnected) placeList()
    refreshPins()
    syncSend()
  }

  function syncSend() {
    const send = input?.closest('[data-bt-composer]')?.querySelector<HTMLButtonElement>(`button.dsb-send:not(.ds-annotation-send)`)
    if (!input || input.disabled || !send?.disabled || !annotations.length || sending) { extraSend.remove(); return }
    extraSend.setAttribute('aria-label', send.getAttribute('aria-label') ?? 'Send message')
    extraSend.title = send.title
    if (!extraSend.firstChild) for (const child of send.childNodes) extraSend.append(child.cloneNode(true))
    if (send.nextElementSibling !== extraSend) send.after(extraSend)
  }

  function sync() {
    const owner = doc.querySelector<HTMLElement>(nativeChat)
    const field = owner?.querySelector<HTMLTextAreaElement>(nativeInput) ?? null
    if (owner !== chat || field !== input) {
      restoreDraft?.()
      if (frame) win.cancelAnimationFrame(frame)
      frame = 0
      sending = false
      composing = false
      compositionEnd = -Infinity
      closeDialog()
      annotations = []
      chat = owner
      input = field
      render()
    } else syncSend()
  }

  function insertAndSend(event: MouseEvent | KeyboardEvent) {
    const owner = chat
    const field = input
    if (!owner || !field || field.disabled || !current(owner, field) || !annotations.length || replay) return
    if (sending) { event.preventDefault(); event.stopImmediatePropagation(); return }
    const draft = field.value
    const block = annotationsPrompt(annotations)
    const wire = draft.includes(block) ? draft : `${draft}${draft.trim() ? '\n' : ''}${block}`
    const start = field.selectionStart
    const end = field.selectionEnd
    const key = event instanceof win.KeyboardEvent ? { key: event.key, ctrlKey: event.ctrlKey, metaKey: event.metaKey } : null
    event.preventDefault()
    event.stopImmediatePropagation()
    sending = true
    restoreDraft = () => {
      restoreDraft = undefined
      if (field.isConnected && field.value === wire) {
        writeNativeInput(win, field, draft)
        field.setSelectionRange(start, end)
      }
    }
    writeNativeInput(win, field, wire)
    frame = win.requestAnimationFrame(() => {
      frame = 0
      const send = field.closest('[data-bt-composer]')?.querySelector<HTMLButtonElement>('button.dsb-send:not(.ds-annotation-send)')
      if (!current(owner, field) || field.disabled || field.value !== wire || !send || send.disabled) {
        restoreDraft?.()
        sending = false
        syncSend()
        return
      }
      let accepted = true
      replay = true
      try {
        if (key) accepted = !field.dispatchEvent(new win.KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true }))
        else send.click()
      } finally { replay = false; sending = false }
      if (!accepted) {
        restoreDraft?.()
        syncSend()
        return
      }
      // The host owns failed sends and restores the full prepared message for retry.
      restoreDraft = undefined
      annotations = []
      render()
      if (!key && current(owner, field) && (doc.activeElement === send || doc.activeElement === doc.body)) field.focus()
    })
  }

  function settleSelection(event: Event) {
    if (dialog || !chat || !input || input.disabled || !current(chat, input)) return
    const target = event.target instanceof win.Element ? event.target : null
    if (!target || target.closest('input, textarea, select, [contenteditable], [data-text-interaction-exclude]')) return
    if (!chat.contains(target) && !(event instanceof win.KeyboardEvent && target === doc.body)) return
    if (event instanceof win.MouseEvent && event.button !== 0) return
    if (event instanceof win.KeyboardEvent && !(event.key === 'Shift' || (event.shiftKey && /^(ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End|PageUp|PageDown)$/.test(event.key)))) return
    const picked = selection()
    if (picked) edit(picked.range, picked.passage, -1, target instanceof win.HTMLElement ? target : null)
  }

  function click(event: MouseEvent) {
    const target = event.target instanceof win.Element ? event.target : null
    if (target?.closest(hostAnnotate)) {
      const picked = selection()
      if (!picked) return
      event.preventDefault()
      event.stopImmediatePropagation()
      edit(picked.range, picked.passage, -1, target.closest('button'))
      return
    }
    const send = target?.closest(sendSelector)
    if (send && chat?.contains(send)) insertAndSend(event)
  }

  function keydown(event: KeyboardEvent) {
    if (event.target !== input || event.defaultPrevented || event.key !== 'Enter' || event.shiftKey || event.altKey || event.isComposing ||
      event.keyCode === 229 || composing || win.performance.now() - compositionEnd < 50 || chat?.querySelector('.dsb-cmenu, [role="listbox"]')) return
    // A plain Enter is a draft edit until the window's roster confirms otherwise.
    if (!event.ctrlKey && !event.metaKey && enterToSend() !== true) return
    insertAndSend(event)
  }

  doc.addEventListener('mouseup', settleSelection, { ...on, capture: true })
  doc.addEventListener('touchend', settleSelection, { ...on, capture: true })
  doc.addEventListener('keyup', settleSelection, { ...on, capture: true })
  doc.addEventListener('click', click, { ...on, capture: true })
  doc.addEventListener('keydown', keydown, { ...on, capture: true })
  doc.addEventListener('compositionstart', event => { if (event.target === input) composing = true }, on)
  doc.addEventListener('compositionend', event => { if (event.target === input) { composing = false; compositionEnd = win.performance.now() } }, on)
  doc.addEventListener('pointerdown', event => {
    const target = event.target as Node
    if (dialog?.contains(target)) return
    if (dialog) closeDialog()
    if (!tray.contains(target) && !list.contains(target)) setList(false)
  }, { ...on, capture: true })
  doc.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !dialog && list.isConnected) setList(false)
  }, on)
  doc.addEventListener('scroll', event => {
    if (!chat?.contains(event.target as Node)) return
    if (dialog?.classList.contains('dsh-enhance-popover')) closeDialog()
    if (annotations.length) refreshPins()
    if (list.isConnected) placeList()
  }, { ...on, capture: true, passive: true })
  win.addEventListener('resize', () => {
    refreshPins()
    if (list.isConnected) placeList()
  }, on)
  const observer = new win.MutationObserver(records => {
    if (!input?.isConnected || input.closest('[hidden]') || records.some(record => !tray.contains(record.target) && !list.contains(record.target) && !pins.contains(record.target) && !dialog?.contains(record.target))) sync()
  })
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] })
  sync()
  return () => {
    events.abort()
    observer.disconnect()
    if (frame) win.cancelAnimationFrame(frame)
    restoreDraft?.()
    closeDialog()
    setList(false)
    tray.remove()
    extraSend.remove()
    pins.remove()
    highlights?.delete(highlightName)
  }
}

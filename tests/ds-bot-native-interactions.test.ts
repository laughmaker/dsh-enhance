// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/ds-bot.ts'
import { installNativeAnnotations } from '../src/client/surfaces/ds-bot/native-annotations.ts'
import { installNativeAnnotationHistory } from '../src/client/surfaces/ds-bot/native-annotation-history.ts'
import { openNativeBrowserTab, openNativeSideDraft } from '../src/client/surfaces/ds-bot/native-controls.ts'
import { installNativeFileMenu, workspacePreviewBytes } from '../src/client/surfaces/ds-bot/native-file-menu.ts'
import { registerNativeFooterPanels } from '../src/client/surfaces/ds-bot/native-footer-panels.ts'

const get = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const wait = () => new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))
const wire = '1. Selected text:\n   Quoted passage\n   User comment:\n   Note'
const composer = `<div class="dsb-composer" data-bt-composer><div class="dsb-composer-tools"></div>
  <div class="dsb-composer-input"><textarea data-bt-composer-input></textarea></div>
  <div class="dsb-composer-trailing"><button type="button" class="dsb-send" disabled aria-label="Send message">↑</button></div></div>`
const fixture = `<div class="dsb-frame" data-surface="bot"><aside class="bt-leftcol"><div class="bt-side"><div class="bt-list">
  <button class="bt-row" aria-current="page" data-bot-id="bot-a">Bot A</button></div><div class="bt-leftcol-foot"></div></div></aside>
  <main class="dsb-main"><div class="dsb-conversation-seat"><div class="dsb-head"><div class="bt-head">
  <button class="bt-pill" aria-expanded="false"><span class="bt-pill-name">Bot A</span></button></div></div>
  <div class="dsb-chat"><div class="dsb-scroll" data-bt-scroll><div class="dsb-column"><div class="dsb-flow" data-bt-flow>
  <div data-bt-message-session="session-a" class="dsb-dsh-asst"><div data-text-interaction-source class="dsb-dsh-asst-body"><p id="passage">Quoted passage</p>
  <p><button class="dsb-file-ref" data-file-ref="notes/example.md" data-file-line="2"><span>example.md</span></button>
  <a href="https://example.org/path">Public website</a><a href="https://bots.local/internal">Bot jump</a></p></div></div>
  </div></div></div>${composer}</div></div></main></div>
  <div class="dsb-selection-host"><div class="bt-selection-actions"><button>Quote</button><button class="bt-quote-annotate">Annotate</button></div></div>`

function setupComposer(enterToSend = () => true, acceptsKey = () => true) {
  const input = get<HTMLTextAreaElement>('textarea[data-bt-composer-input]')
  const send = get<HTMLButtonElement>('.dsb-send')
  const sent: string[] = []
  let controlled = ''
  input.addEventListener('input', () => { controlled = input.value; send.disabled = !controlled.trim() })
  const submit = () => {
    if (!controlled.trim()) return
    sent.push(controlled.trim())
    input.value = controlled = ''
    send.disabled = true
  }
  input.addEventListener('keydown', event => {
    if (acceptsKey() && event.key === 'Enter' && !event.shiftKey && !event.isComposing &&
      (event.ctrlKey || event.metaKey || enterToSend())) {
      event.preventDefault()
      submit()
    }
  })
  send.addEventListener('click', submit)
  const type = (value: string) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })) }
  return { input, sent, type }
}

function choosePassage() {
  const range = document.createRange()
  range.selectNodeContents(get('#passage'))
  document.getSelection()!.removeAllRanges()
  document.getSelection()!.addRange(range)
  get<HTMLButtonElement>('.bt-quote-annotate').click()
  const note = get<HTMLTextAreaElement>('.ds-annotation-editor textarea')
  note.value = 'Note'
  return note
}

function rememberPassage() {
  choosePassage().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
}

function mockPanel(menuLabel: string, run: () => void) {
  get('.bt-pill').addEventListener('click', () => {
    get('.bt-pill').setAttribute('aria-expanded', 'true')
    get('.dsb-frame').insertAdjacentHTML('beforeend', `<aside class="bt-panel" data-view="details"><div class="bt-panel-view">
      <div class="bt-drawer-top"><span data-info-row="more"><span class="bt-pmenu"><button class="bt-round" aria-expanded="false">+</button></span></span></div>
      <div class="bt-drawer-id"><button class="bt-drawer-name">Bot A</button></div></div></aside>`)
    get('[data-info-row="more"] button').onclick = () => {
      get('[data-info-row="more"] button').setAttribute('aria-expanded', 'true')
      get('.bt-pmenu').insertAdjacentHTML('beforeend', `<div role="menu" class="bt-pmenu-pop"><button role="menuitem">${menuLabel}</button></div>`)
      get('.bt-pmenu-pop button').onclick = run
    }
  })
}

function mountedPanel(mode: string, tab: string, view: string) {
  const panel = get('.bt-panel')
  panel.setAttribute('data-view', mode)
  panel.innerHTML = `<div class="bt-ptabs"><div class="bt-ptabs-in"><button class="bt-ptab-bot" title="Bot A">Bot A</button>${tab}</div></div>${view}`
}

let disposers: (() => void)[]
beforeEach(() => {
  document.documentElement.lang = 'en'
  document.body.innerHTML = fixture
  disposers = []
})
afterEach(() => {
  for (const dispose of disposers.reverse()) dispose()
  window.localStorage.clear()
  document.getSelection()?.removeAllRanges()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('DS Bot 0.4.3 native interaction adapters', () => {
  it('keeps the active quote highlighted only while its editor is open', async () => {
    setupComposer()
    const highlights = new Map<string, unknown>()
    class FakeHighlight extends Set<Range> { constructor(...ranges: Range[]) { super(ranges) } }
    vi.stubGlobal('CSS', { highlights })
    vi.stubGlobal('Highlight', FakeHighlight)
    const dispose = installNativeAnnotations(document)
    disposers.push(dispose)
    const draftHighlight = new FakeHighlight()
    const select = () => {
      const range = document.createRange()
      range.selectNodeContents(get('#passage'))
      document.getSelection()!.removeAllRanges()
      document.getSelection()!.addRange(range)
      get('#passage').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
      expect([...highlights.get('ds-enhance-editing') as FakeHighlight][0].toString()).toBe('Quoted passage')
    }
    select()
    highlights.set('ds-enhance-annotated', draftHighlight)
    get('.ds-annotation-editor').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(highlights.has('ds-enhance-editing')).toBe(false)
    expect(highlights.get('ds-enhance-annotated')).toBe(draftHighlight)
    select()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    expect(highlights.has('ds-enhance-editing')).toBe(false)
    expect(highlights.get('ds-enhance-annotated')).toBe(draftHighlight)
    select()
    get('.ds-annotation-editor textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    expect(highlights.has('ds-enhance-editing')).toBe(false)
    select()
    get('.dsb-chat').outerHTML = `<div class="dsb-chat">${composer}</div>`
    await Promise.resolve()
    expect(highlights.has('ds-enhance-editing')).toBe(false)
    get('.dsb-chat').outerHTML = `<div class="dsb-chat"><div data-text-interaction-source><p id="passage">Quoted passage</p></div>${composer}</div>`
    await Promise.resolve()
    select()
    dispose()
    expect(highlights.has('ds-enhance-editing')).toBe(false)
  })

  it('does not intercept an ordinary link click with no selection', () => {
    setupComposer()
    disposers.push(installNativeAnnotations(document))
    const link = get<HTMLAnchorElement>('a[href="https://example.org/path"]')
    const clicked = vi.fn((event: MouseEvent) => event.preventDefault())
    link.addEventListener('click', clicked)
    link.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
    link.click()
    expect(clicked).toHaveBeenCalledOnce()
    expect(document.querySelector('.ds-annotation-editor')).toBeNull()
  })

  it('opens the editor when a text selection ends, without opening it again for unrelated keys', () => {
    setupComposer()
    disposers.push(installNativeAnnotations(document))
    const passage = get('#passage')
    const range = document.createRange()
    range.selectNodeContents(passage)
    document.getSelection()!.addRange(range)
    passage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
    const editor = get('.ds-annotation-editor')
    expect(editor.querySelector('.dsh-enhance-popover__quote')?.textContent).toBe('Quoted passage')
    expect(document.activeElement).toBe(editor.querySelector('textarea'))
    expect(document.getSelection()?.isCollapsed).toBe(true)
    const clipboard = { setData: vi.fn() }
    const copy = new Event('copy', { bubbles: true, cancelable: true })
    Object.defineProperty(copy, 'clipboardData', { value: clipboard })
    editor.querySelector('textarea')!.dispatchEvent(copy)
    expect(copy.defaultPrevented).toBe(true)
    expect(clipboard.setData).toHaveBeenCalledWith('text/plain', 'Quoted passage')
    passage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
    expect(document.querySelectorAll('.ds-annotation-editor')).toHaveLength(1)
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(document.querySelector('.ds-annotation-editor')).toBeNull()
    document.activeElement instanceof HTMLElement && document.activeElement.blur()
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(range)
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'c', bubbles: true, metaKey: true }))
    expect(document.querySelector('.ds-annotation-editor')).toBeNull()
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', bubbles: true }))
    expect(document.querySelector('.dsh-enhance-popover__quote')?.textContent).toBe('Quoted passage')
  })

  it('does not open the editor for inputs, non-primary clicks or excluded source content', () => {
    setupComposer()
    disposers.push(installNativeAnnotations(document))
    const passage = get('#passage')
    const range = document.createRange()
    range.selectNodeContents(passage)
    document.getSelection()!.addRange(range)
    passage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2 }))
    get('textarea').dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
    expect(document.querySelector('.ds-annotation-editor')).toBeNull()
    passage.setAttribute('data-text-interaction-exclude', '')
    passage.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }))
    expect(document.querySelector('.ds-annotation-editor')).toBeNull()
  })

  it('saves an empty quote identically by clicking the check or pressing Enter', async () => {
    const { sent } = setupComposer()
    disposers.push(installNativeAnnotations(document))
    for (const action of ['click', 'enter', 'nonempty'] as const) {
      const note = choosePassage()
      note.value = action === 'nonempty' ? 'Note' : ''
      note.dispatchEvent(new Event('input'))
      const check = get<HTMLButtonElement>('.dsh-enhance-popover__confirm')
      expect(check.disabled).toBe(false)
      if (action === 'enter') note.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      else check.click()
      expect(document.querySelector('.ds-annotation-editor')).toBeNull()
      expect(get('.dsh-enhance-tray__label').textContent).toBe('1 annotations')
      get<HTMLButtonElement>('.ds-annotation-send').click()
      await wait()
    }
    expect(sent).toHaveLength(3)
    expect(sent[0]).toBe(sent[1])
    expect(sent[0]).toContain('Quoted passage')
    expect(sent[0]).not.toContain('User comment:')
    expect(sent[2]).toBe(wire)
  })

  it('uses the original annotation controls for creating, editing and clearing drafts', () => {
    setupComposer()
    disposers.push(installNativeAnnotations(document))
    const note = choosePassage()
    expect(note.classList.contains('dsh-enhance-popover__input')).toBe(true)
    const add = get<HTMLButtonElement>('.dsh-enhance-popover__confirm')
    expect(add.disabled).toBe(false)
    note.dispatchEvent(new Event('input'))
    expect(add.disabled).toBe(false)
    add.click()
    const chip = get<HTMLButtonElement>('.dsh-enhance-tray__chip')
    expect(chip.textContent).toBe('1 annotations')
    chip.click()
    expect(chip.getAttribute('aria-expanded')).toBe('true')
    const list = get('.dsh-enhance-tray__list')
    expect(list.parentElement).toBe(document.body)
    expect(list.querySelector('.dsh-enhance-tray__passage')?.textContent).toBe('Quoted passage')
    get<HTMLButtonElement>('.dsh-enhance-tray__list button[aria-label="Edit this annotation"]').click()
    const field = get<HTMLTextAreaElement>('.dsh-enhance-edit__field')
    expect(field.selectionStart).toBe(4)
    field.value = 'Updated note'
    get<HTMLButtonElement>('.dsh-enhance-edit__confirm').click()
    expect(list.querySelector('.dsh-enhance-tray__note')?.textContent).toBe('Updated note')
    get<HTMLButtonElement>('.dsh-enhance-tray__clear').click()
    expect(document.querySelector('.dsh-enhance-tray, .dsh-enhance-tray__list')).toBeNull()
  })

  it('queues without modifying the draft, decorates one explicit send and leaves later messages alone', async () => {
    const { input, sent, type } = setupComposer()
    disposers.push(installNativeAnnotations(document))
    rememberPassage()
    expect(get('.dsh-enhance-tray__label').textContent).toBe('1 annotations')
    expect(input.value).toBe('')
    const extra = get<HTMLButtonElement>('.ds-annotation-send')
    expect(extra.disabled).toBe(false)
    extra.click()
    await wait()
    expect(sent).toEqual([wire])
    expect(get('.ds-annotation-tray')).toBeNull()
    type('ordinary')
    get<HTMLButtonElement>('.dsb-send').click()
    expect(sent).toEqual([wire, 'ordinary'])
  })

  it('honors native send policy and IME, restores an ignored key, and cancels when a conversation changes', async () => {
    let enter = false
    let acceptsKey = true
    const { input, sent, type } = setupComposer(() => enter, () => acceptsKey)
    disposers.push(installNativeAnnotations(document, () => enter))
    rememberPassage()
    type('draft')
    const press = (options: KeyboardEventInit) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...options }))
    expect(press({ isComposing: true })).toBe(true)
    expect(press({ shiftKey: true })).toBe(true)
    expect(press({})).toBe(true)
    await wait()
    expect(sent).toEqual([])
    expect(input.value).toBe('draft')
    acceptsKey = false
    enter = true
    expect(press({})).toBe(false)
    await wait()
    expect(input.value).toBe('draft')
    expect(get('.dsh-enhance-tray__label').textContent).toBe('1 annotations')
    acceptsKey = true
    press({ metaKey: true })
    get('.dsb-chat').outerHTML = `<div class="dsb-chat">${composer}</div>`
    await wait()
    expect(sent).toEqual([])
    expect(get<HTMLTextAreaElement>('textarea[data-bt-composer-input]').value).toBe('')
    expect(get('.ds-annotation-tray')).toBeNull()
  })

  it('uses the roster preference supplied by the native shell overlay', async () => {
    let renderOverlay: ((props: { useRoster: (selector: (value: unknown) => boolean) => boolean }) => unknown) | undefined
    apply({
      effect: mount => { disposers.push(mount()) },
      get: () => ({ useEffect: (mount: () => () => void) => { disposers.push(mount()) } }),
      slot: ({ name }, component) => { if (name === 'shell.overlay') renderOverlay = component },
    })
    let enterToSend = false
    const { input, sent, type } = setupComposer(() => enterToSend)
    const useRoster = (selector: (state: unknown) => boolean) => selector({ prefs: { enterToSend } })
    const press = () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    renderOverlay!({ useRoster })
    rememberPassage()
    type('draft')
    expect(press()).toBe(true)
    expect(input.value).toBe('draft')
    enterToSend = true
    renderOverlay!({ useRoster })
    expect(press()).toBe(false)
    await wait()
    expect(sent).toEqual([`draft\n${wire}`])
  })

  it('renders numbered history on mount and on updates, and retains native controls and raw text', async () => {
    get('.dsb-flow').insertAdjacentHTML('beforeend', '<div class="dsb-dsh-user"><div class="bt-ubody" data-text-interaction-source></div><button aria-label="Copy message">copy</button></div>')
    const bubble = get('.bt-ubody')
    bubble.textContent = `Before\n${wire}\n\nAfter`
    const textNode = bubble.firstChild!
    const stop = installNativeAnnotationHistory(document)
    disposers.push(stop)
    expect(bubble.firstChild).toBe(textNode)
    expect(get('.dsh-enhance-anno__quote').textContent).toBe('Quoted passage')
    expect(get('.dsh-enhance-anno__label--comment').textContent).toBe('User comment')
    expect(get('[aria-label="Copy message"]')).not.toBeNull()
    textNode.textContent = wire.replace('Note', 'Updated')
    await wait()
    expect(get('.dsh-enhance-anno__comment').textContent).toBe('Updated')
    bubble.insertAdjacentHTML('afterbegin', '<button class="dsb-file-ref">native file</button>')
    await wait()
    expect(get('.dsh-enhance-anno')).toBeNull()
    expect(get('.bt-ubody button')?.textContent).toBe('native file')
    stop()
    expect(bubble.firstChild?.nextSibling).toBe(textNode)
  })

  it('opens and reuses the real side-chat controls as a draft without a Send action', async () => {
    const send = vi.fn()
    mockPanel('Side chat', () => {
      mountedPanel('side', '<div class="bt-ptab-side" data-side="side-a" data-selected><button role="tab">Side chat</button></div>',
        '<div class="bt-panel-view"><div class="bt-sidechat"><textarea class="bt-side-input"></textarea><button class="bt-side-send">Send</button></div></div>')
      get('.bt-side-send').onclick = send
    })
    const signal = new AbortController().signal
    expect(await openNativeSideDraft(document, get('.dsb-chat'), wire, signal)).toBe(true)
    expect(get<HTMLTextAreaElement>('.bt-side-input').value).toBe(wire)
    expect(document.activeElement).toBe(get('.bt-side-input'))
    expect(await openNativeSideDraft(document, get('.dsb-chat'), 'Another question', signal)).toBe(true)
    expect(get<HTMLTextAreaElement>('.bt-side-input').value).toBe(`${wire}\n\nAnother question`)
    expect(send).not.toHaveBeenCalled()
  })

  it('only submits the address on the newly opened browser tab', async () => {
    const submit = vi.fn((event: SubmitEvent) => event.preventDefault())
    mockPanel('Browser', () => {
      mountedPanel('browser', '<div data-tab="new-browser" data-selected></div>',
        '<div class="bt-panel-view"><form class="bt-browser-address"><input></form></div>')
      get('form').onsubmit = submit
    })
    expect(await openNativeBrowserTab(document, 'https://example.org/path', new AbortController().signal)).toBe(true)
    expect(get<HTMLInputElement>('.bt-browser-address input').value).toBe('https://example.org/path')
    expect(submit).toHaveBeenCalledOnce()
  })

  it('routes a file to the message workspace and a web link to the valid menu only', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true, value: { ok: true } }) })
    vi.stubGlobal('fetch', fetchMock)
    disposers.push(installNativeFileMenu(document))
    const context = (selector: string) => get(selector).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
    expect(context('a[href^="https://bots.local"]')).toBe(true)
    expect(context('.dsb-file-ref span')).toBe(false)
    expect(document.activeElement?.getAttribute('data-action')).toBe('preview')
    get<HTMLButtonElement>('[data-action="default"]').click()
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ endpoint: 'workspace-open', payload: { sessionId: 'session-a', path: 'notes/example.md', action: 'open' } })
    expect(document.activeElement).toBe(get('.dsb-file-ref'))
    expect(context('a[href^="https://example.org"]')).toBe(false)
    expect(get('.dsh-file-menu').textContent).not.toContain('New window')
    get('.dsh-file-menu button').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(get('.dsh-file-menu')).toBeNull()
    expect(document.activeElement).toBe(get('a[href^="https://example.org"]'))
    get('.dsb-frame').insertAdjacentHTML('beforeend', `<aside class="bt-panel" data-view="side"><div class="bt-side-scroll"><button class="dsb-file-ref" data-file-ref="notes/side.md">Side file</button></div></aside>`)
    expect(context('.bt-side-scroll .dsb-file-ref')).toBe(false)
    get<HTMLButtonElement>('[data-action="default"]').click()
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toEqual({ endpoint: 'workspace-open', payload: { sessionId: 'bot-a', path: 'notes/side.md', action: 'open' } })
  })

  it('refuses transformed or partial file previews and preserves bytes of exact files', async () => {
    const runtime = { Response, TextEncoder, atob } as unknown as Window & typeof globalThis
    expect(workspacePreviewBytes(runtime, { kind: 'pdf', size: 3, base64: 'YWJj', convertedFrom: '.docx' }, 'save')).toBeUndefined()
    expect(workspacePreviewBytes(runtime, { kind: 'text', size: 8, text: 'short', truncated: true }, 'copy')).toBeUndefined()
    expect(workspacePreviewBytes(runtime, { kind: 'text', size: 6, text: '你好' }, 'copy')).toBeDefined()
    expect(await workspacePreviewBytes(runtime, { kind: 'image', size: 3, base64: 'AGH/' }, 'save')?.arrayBuffer()).toEqual(new Uint8Array([0, 97, 255]).buffer)
  })

  it('only renders a footer shortcut for a matching native panel and uses its real sidebar row', () => {
    const actions = vi.fn()
    get('.bt-list').insertAdjacentHTML('beforeend', '<button class="bt-row" aria-label="Open Artifact">Open Artifact</button>')
    get('.bt-list [aria-label="Open Artifact"]').addEventListener('click', actions)
    const entries = new Map<string, { id?: string; key?: string; component: unknown }[]>()
    const useEffect = (mount: () => () => void) => { disposers.push(mount()) }
    const createElement = (tag: string, props: object, ...children: unknown[]) => ({ tag, props, children })
    let component = () => undefined as unknown
    registerNativeFooterPanels({
      effect: mount => { disposers.push(mount()) },
      get: () => ({ createElement, useEffect, useState: () => [0, () => {}] }),
      slots: { entries: name => entries.get(name) ?? [], subscribe: () => () => {} },
      slot: (_options, render) => { component = render },
    }, document)
    const children = () => (component() as { children: { props: { onClick(event: { currentTarget: HTMLButtonElement }): void } }[] }).children
    expect(children()).toHaveLength(0)
    entries.set('main', [{ key: 'open-artifact', component: () => null }])
    expect(children()).toHaveLength(0)
    entries.set('sidebar.panellist', [{ id: 'open-artifact', component: () => null }])
    expect(children()).toHaveLength(1)
    get('.bt-leftcol-foot').insertAdjacentHTML('beforeend', '<button id="shortcut"/>')
    children()[0]!.props.onClick({ currentTarget: get<HTMLButtonElement>('#shortcut') })
    expect(actions).toHaveBeenCalledOnce()
    entries.set('sidebar.footer.action', [{ id: 'open-artifact', component: () => null }])
    expect(children()).toHaveLength(0)
  })
})

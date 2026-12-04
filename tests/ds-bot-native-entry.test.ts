// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { apply } from '../src/client/ds-bot.ts'
import { installPanelWidths } from '../src/client/surfaces/ds-bot/panel-widths.ts'

it('mounts standalone DS Bot styles before the sidebar exists and releases them on unload', () => {
  const cleanups: (() => void)[] = []
  const ctx = { effect: (mount: () => () => void) => { cleanups.push(mount()) } }
  try {
    expect(document.querySelector('.bt-leftcol')).toBeNull()
    apply(ctx)
    const sheets = [...document.head.querySelectorAll('style[data-plugin="ds-bot-enhance"]')]
    expect(sheets.map(sheet => sheet.getAttribute('data-plugin-css'))).toEqual([
      'ds-bot-enhance/document-preview.css',
      'ds-bot-enhance/chat-markdown.css',
      'ds-bot-enhance/ds-bot-chrome.css',
      'ds-bot-enhance/ds-bot-markdown-anchors.css',
      'ds-bot-enhance/annotation-display.css',
      'ds-bot-enhance/file-menu.css',
      'ds-bot-enhance/ds-bot-interactions.css',
    ])
    const [preview, markdown, chrome] = sheets.map(sheet => sheet.textContent)
    expect(preview).toContain('.dsb-pv-md')
    expect(markdown).toContain('.dsb-dsh-asst-body')
    expect(chrome).toContain('.dsb-head:has(.bt-head) .bt-pill')
    expect(chrome).toContain('html[data-ds-enhance-mac] :is(.bt-title-toggle, .bt-side-collapse')
    expect(chrome).not.toContain('.dsb-head:has(.bt-head)::before')
  } finally {
    for (const dispose of cleanups.reverse()) dispose()
  }
  expect(document.head.querySelector('[data-plugin="ds-bot-enhance"]')).toBeNull()
})

it('hides the macOS sidebar toggles without hiding other controls', () => {
  const cleanups: (() => void)[] = []
  document.documentElement.setAttribute('data-ds-enhance-mac', '')
  document.body.innerHTML = '<button class="bt-title-toggle">Open</button><button class="bt-side-collapse">Collapse</button><button class="bt-round">Search</button>'
  try {
    apply({ effect: mount => { cleanups.push(mount()) } })
    expect(getComputedStyle(document.querySelector('.bt-title-toggle')!).display).toBe('none')
    expect(getComputedStyle(document.querySelector('.bt-side-collapse')!).display).toBe('none')
    expect(getComputedStyle(document.querySelector('.bt-round')!).display).not.toBe('none')
  } finally {
    for (const dispose of cleanups.reverse()) dispose()
    document.documentElement.removeAttribute('data-ds-enhance-mac')
    document.body.replaceChildren()
  }
})

it('limits tail anchoring to the following native conversation and releases it on unload', () => {
  const cleanups: (() => void)[] = []
  document.body.innerHTML = '<div class="dsb-scroll" data-bt-scroll data-bt-following-tail="true"><div class="dsb-column"></div></div><div class="dsb-scroll" data-bt-scroll data-bt-following-tail="false"><div class="dsb-column"></div></div>'
  const columns = document.querySelectorAll<HTMLElement>('.dsb-column')
  try {
    apply({ effect: mount => { cleanups.push(mount()) } })
    expect(getComputedStyle(columns[0]!).getPropertyValue('overflow-anchor')).toBe('none')
    expect(getComputedStyle(columns[1]!).getPropertyValue('overflow-anchor')).not.toBe('none')
    columns[0]!.parentElement!.dataset.btFollowingTail = 'false'
    expect(getComputedStyle(columns[0]!).getPropertyValue('overflow-anchor')).not.toBe('none')
    columns[1]!.parentElement!.dataset.btFollowingTail = 'true'
    expect(getComputedStyle(columns[1]!).getPropertyValue('overflow-anchor')).toBe('none')
    while (cleanups.length) cleanups.pop()!()
    expect(getComputedStyle(columns[1]!).getPropertyValue('overflow-anchor')).not.toBe('none')
  } finally {
    for (const dispose of cleanups.reverse()) dispose()
    document.body.replaceChildren()
  }
})

function widthFixture(windowWidth = 1160, onLeftCommit?: (width: number) => void) {
  vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(windowWidth)
  document.body.innerHTML = `<div class="dsb-frame" data-surface="bot"><main class="dsb-main" data-bt-center></main></div>
    <div class="bt-leftcol" data-left="open" style="width: 280px"><div class="bt-leftcol-grip" role="separator"></div></div>
    <aside class="bt-panel" data-view="details" style="--bt-panel-w: 330px"><div class="bt-panel-grip" role="separator"></div></aside>`
  const center = document.querySelector<HTMLElement>('[data-bt-center]')!
  const left = document.querySelector<HTMLElement>('.bt-leftcol')!
  const right = document.querySelector<HTMLElement>('.bt-panel')!
  const leftGrip = left.firstElementChild!
  const rightGrip = right.firstElementChild!
  left.getBoundingClientRect = () => new DOMRect(0, 0, parseFloat(left.style.width), 500)
  right.getBoundingClientRect = () => new DOMRect(0, 0, parseFloat(right.style.width || right.style.getPropertyValue('--bt-panel-w')), 500)
  let dispose = installPanelWidths(document, onLeftCommit)
  return {
    center, left, right, leftGrip, rightGrip,
    reload() { dispose(); dispose = installPanelWidths(document, onLeftCommit) },
    unload() { dispose() },
    clean() { dispose(); vi.restoreAllMocks(); window.localStorage.clear(); document.body.replaceChildren() },
  }
}

function pointer(target: EventTarget, type: string, clientX: number, id = 1) {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, button: 0, pointerId: id, clientX,
    buttons: ['pointerdown', 'pointermove'].includes(type) ? 1 : 0,
  }))
}

async function nextPaint() {
  await Promise.resolve()
  await new Promise(resolve => requestAnimationFrame(resolve))
}

it('resizes both native columns and their chat insets, caps the combined widths, and restores preferences', () => {
  const fixture = widthFixture()
  const { center, left, right, leftGrip, rightGrip } = fixture
  try {
    pointer(leftGrip, 'pointerdown', 280)
    pointer(document, 'pointermove', 240)
    expect([left.style.width, center.style.marginLeft]).toEqual(['240px', '240px'])
    pointer(document, 'pointerup', 240)
    pointer(rightGrip, 'pointerdown', 830)
    pointer(document, 'pointermove', 870)
    expect([right.style.width, center.style.marginRight]).toEqual(['290px', '290px'])
    pointer(document, 'pointerup', 870)
    pointer(leftGrip, 'pointerdown', 240)
    pointer(document, 'pointerup', 500)
    expect(left.style.width).toBe('420px')
    expect(right.style.width).toBe('290px')
    pointer(rightGrip, 'pointerdown', 870)
    pointer(document, 'pointermove', 500)
    expect([center.style.marginLeft, center.style.marginRight]).toEqual(['420px', '320px'])
    expect(window.innerWidth - parseFloat(center.style.marginLeft) - parseFloat(center.style.marginRight)).toBe(420)
    pointer(document, 'pointerup', 500)
    fixture.reload()
    expect([left.style.width, right.style.width]).toEqual(['420px', '320px'])
    fixture.unload()
    expect(left.style.width).toBe('280px')
    expect(right.style.width).toBe('')
    expect(right.style.getPropertyValue('--bt-panel-w')).toBe('330px')
    expect([center.style.marginLeft, center.style.marginRight]).toEqual(['', ''])
  } finally { fixture.clean() }
})

it('restores the previous width on cancellation and releases insets to the host on drawer and overlay transitions', async () => {
  const fixture = widthFixture()
  const { center, left, right, leftGrip, rightGrip } = fixture
  try {
    pointer(leftGrip, 'pointerdown', 280)
    pointer(document, 'pointerup', 230)
    pointer(rightGrip, 'pointerdown', 830)
    pointer(document, 'pointerup', 870)
    pointer(rightGrip, 'pointerdown', 870)
    pointer(document, 'pointermove', 740)
    pointer(rightGrip, 'lostpointercapture', 740, 2)
    expect(right.style.width).toBe('420px')
    pointer(rightGrip, 'lostpointercapture', 740)
    expect(right.style.width).toBe('290px')
    expect(document.documentElement.hasAttribute('data-ds-enhance-resizing')).toBe(false)
    left.dataset.left = 'drawer'
    right.dataset.overlay = ''
    right.style.setProperty('--bt-panel-w', '315px')
    await nextPaint()
    expect(left.style.width).toBe('230px')
    expect(right.style.width).toBe('')
    expect(right.style.getPropertyValue('--bt-panel-w')).toBe('315px')
    expect([center.style.marginLeft, center.style.marginRight]).toEqual(['', ''])
    left.dataset.left = 'rail'
    left.style.width = '88px'
    await nextPaint()
    expect(left.style.width).toBe('88px')
  } finally { fixture.clean() }
})

it('hands a fold to the host, saves only a native rail expansion, and lets browser resize pass through', async () => {
  const fixture = widthFixture()
  const { center, left, right, leftGrip, rightGrip } = fixture
  const onNativeDown = vi.fn()
  leftGrip.addEventListener('pointerdown', onNativeDown)
  leftGrip.addEventListener('pointerup', event => {
    const open = (event as PointerEvent).clientX >= 176
    left.dataset.left = open ? 'open' : 'rail'
    left.style.width = open ? '300px' : '88px'
  })
  try {
    pointer(leftGrip, 'pointerdown', 280)
    pointer(leftGrip, 'pointerup', 230)
    expect(onNativeDown).not.toHaveBeenCalled()
    pointer(leftGrip, 'pointerdown', 230)
    pointer(leftGrip, 'pointermove', 150)
    expect(onNativeDown).toHaveBeenCalledTimes(1)
    expect(center.style.marginLeft).toBe('')
    pointer(leftGrip, 'pointerup', 150)
    await nextPaint()
    expect(left.style.width).toBe('88px')
    pointer(leftGrip, 'pointerdown', 88)
    pointer(leftGrip, 'pointerup', 300)
    await nextPaint()
    expect(center.style.marginLeft).toBe('300px')
    right.dataset.view = 'browser'
    let rightReachedHost = false
    rightGrip.addEventListener('pointerdown', () => { rightReachedHost = true })
    pointer(rightGrip, 'pointerdown', 830)
    pointer(rightGrip, 'pointerup', 730)
    expect(rightReachedHost).toBe(true)
    fixture.reload()
    expect(left.style.width).toBe('300px')
    expect(center.style.marginLeft).toBe('300px')
    expect(center.style.marginRight).toBe('')
  } finally { fixture.clean() }
})

it('commits the left width to native layout before its Browser drag computes the available room', async () => {
  let hostLeft = 280
  const fixture = widthFixture(1209, width => { hostLeft = Math.max(264, Math.min(420, width)) })
  const { center, left, right, leftGrip, rightGrip } = fixture
  try {
    pointer(leftGrip, 'pointerdown', 280)
    pointer(document, 'pointerup', 420)
    expect([left.style.width, hostLeft]).toEqual(['420px', 420])
    right.dataset.view = 'browser'
    right.style.setProperty('--bt-panel-w', '360px')
    center.style.setProperty('margin-right', '360px', 'important')
    await nextPaint()
    rightGrip.addEventListener('pointerdown', down => {
      const start = (down as PointerEvent).clientX
      const initial = 360
      const move = (event: Event) => {
        const desired = Math.max(360, Math.min(initial + start - (event as PointerEvent).clientX, window.innerWidth - hostLeft - 420))
        right.style.setProperty('--bt-panel-w', `${desired}px`)
        center.style.setProperty('margin-right', `${desired}px`, 'important')
      }
      rightGrip.addEventListener('pointermove', move)
      rightGrip.addEventListener('pointerup', event => { move(event); rightGrip.removeEventListener('pointermove', move) }, { once: true })
    })
    pointer(rightGrip, 'pointerdown', 849)
    pointer(rightGrip, 'pointermove', 620)
    expect([left.style.width, center.style.marginRight]).toEqual(['420px', '369px'])
    expect(window.innerWidth - parseFloat(center.style.marginLeft) - parseFloat(center.style.marginRight)).toBe(420)
    pointer(rightGrip, 'pointerup', 620)
    await nextPaint()
    expect([left.style.width, center.style.marginLeft, center.style.marginRight]).toEqual(['420px', '420px', '369px'])
    right.dataset.view = 'details'
    await nextPaint()
    expect(left.style.width).toBe('420px')
  } finally { fixture.clean() }
})

it('binds the native shell width action and releases it on unmount', () => {
  const cleanups: (() => void)[] = []
  const slots = new Map<string, (props: unknown) => unknown>()
  const ctx = {
    effect: (mount: () => () => void) => { cleanups.push(mount()) },
    get: () => ({ useEffect: (mount: () => () => void) => { cleanups.push(mount()) } }),
    slot: (options: { id: string }, component: (props: unknown) => unknown) => { slots.set(options.id, component) },
  }
  document.body.innerHTML = '<div class="bt-leftcol" data-left="open" style="width:280px"><div class="bt-leftcol-grip"></div></div>'
  const left = document.querySelector<HTMLElement>('.bt-leftcol')!
  left.getBoundingClientRect = () => new DOMRect(0, 0, parseFloat(left.style.width), 500)
  try {
    apply(ctx)
    const action = vi.fn()
    slots.get('dsh-enhance:sidebar-width')!({ actions: { setSidebarWidth: action } })
    const grip = left.firstElementChild!
    pointer(grip, 'pointerdown', 280)
    pointer(document, 'pointerup', 420)
    expect(action).toHaveBeenLastCalledWith(420)
    expect(action).toHaveBeenCalledTimes(1)
  } finally {
    for (const dispose of cleanups.reverse()) dispose()
    window.localStorage.clear()
    document.body.replaceChildren()
  }
})

it('keeps the legacy shell column inset', () => {
  const fixture = widthFixture()
  const { center, leftGrip } = fixture
  try {
    center.removeAttribute('data-bt-center')
    center.className = 'legacy_centerCol'
    const hostSidebar = document.createElement('div')
    hostSidebar.className = 'legacy_sidebarCol'
    hostSidebar.getBoundingClientRect = () => new DOMRect(0, 0, 48, 500)
    document.body.append(hostSidebar)
    pointer(leftGrip, 'pointerdown', 280)
    pointer(document, 'pointerup', 230)
    expect(center.style.marginLeft).toBe('182px')
  } finally { fixture.clean() }
})

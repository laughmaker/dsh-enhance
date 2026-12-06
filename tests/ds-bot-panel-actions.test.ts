// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { installPanelActions } from '../src/client/surfaces/ds-bot/panel-actions.ts'

it('keeps untabbed Details native while retaining the tabbed Bot actions menu', async () => {
  const proto = HTMLElement.prototype
  const show = Object.getOwnPropertyDescriptor(proto, 'showPopover')
  const hide = Object.getOwnPropertyDescriptor(proto, 'hidePopover')
  Object.defineProperty(proto, 'showPopover', { configurable: true, value() {} })
  Object.defineProperty(proto, 'hidePopover', { configurable: true, value() {} })
  document.body.innerHTML = `<aside class="bt-panel" data-view="details"><div class="bt-panel-view">
    <div class="bt-drawer-top"><span data-info-row="settings"><button aria-label="Edit Bot">Edit Bot</button></span>
      <button aria-label="New tab">New tab</button><button aria-label="Close details">Close details</button></div>
    <div class="bt-drawer-id"><span class="bt-mark"><span class="bt-mark" data-shape="image"><img class="bt-mark-img"></span></span>
      <button class="bt-drawer-name">Bot A</button><span class="bt-drawer-role">Chief</span></div>
    </div></aside>`
  const dispose = installPanelActions(document, { native: true })
  try {
    expect(document.querySelector('.ds-panel-actions')).toBeNull()
    const panel = document.querySelector<HTMLElement>('.bt-panel')!
    panel.insertAdjacentHTML('afterbegin', `<div class="bt-ptabs"><div class="bt-ptabs-in">
      <button class="bt-ptab-bot" title="Bot A" aria-selected="true"><span class="bt-mark"></span></button></div></div>`)
    await Promise.resolve()
    const arrow = document.querySelector<HTMLButtonElement>('.bt-ptab-bot + .ds-panel-actions')!
    expect(arrow).not.toBeNull()
    expect(document.querySelector('.bt-drawer-name + .ds-panel-actions')).toBeNull()
    arrow.click()
    expect(arrow.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('.bt-drawer-top')?.getAttribute('role')).toBe('dialog')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    expect(arrow.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(arrow)
    panel.querySelector('.bt-ptabs')!.remove()
    await Promise.resolve()
    expect(document.querySelector('.ds-panel-actions')).toBeNull()
    expect(document.querySelector('.bt-drawer-name')?.textContent).toBe('Bot A')
    expect(document.querySelector('.bt-drawer-role')?.textContent).toBe('Chief')
    expect(document.querySelectorAll('.bt-drawer-top button')).toHaveLength(3)
  } finally {
    dispose()
    if (show) Object.defineProperty(proto, 'showPopover', show)
    else Reflect.deleteProperty(proto, 'showPopover')
    if (hide) Object.defineProperty(proto, 'hidePopover', hide)
    else Reflect.deleteProperty(proto, 'hidePopover')
  }
})

it('removes the actions arrow while browser or side tabs exist and restores native details controls', async () => {
  const proto = HTMLElement.prototype
  const show = Object.getOwnPropertyDescriptor(proto, 'showPopover')
  const hide = Object.getOwnPropertyDescriptor(proto, 'hidePopover')
  Object.defineProperty(proto, 'showPopover', { configurable: true, value() {} })
  Object.defineProperty(proto, 'hidePopover', { configurable: true, value() {} })
  document.body.innerHTML = `<aside class="bt-panel" data-view="details"><div class="bt-ptabs"><div class="bt-ptabs-in">
    <button class="bt-ptab-bot" title="Bot A" aria-selected="true"><span class="bt-mark"></span></button>
    </div></div><div class="bt-panel-view"><div class="bt-drawer-top"><button aria-label="Settings">Settings</button></div>
    <div class="bt-drawer-id"><button class="bt-drawer-name">Bot A</button></div></div></aside>`
  const dispose = installPanelActions(document, { native: true })
  try {
    const strip = document.querySelector('.bt-ptabs-in')!
    expect(strip.querySelector('.ds-panel-actions')).not.toBeNull()
    for (const attribute of ['data-tab="browser"', 'data-side="chat"']) {
      strip.insertAdjacentHTML('beforeend', `<div class="bt-ptab-wrap" ${attribute}><button>Tab</button></div>`)
      await Promise.resolve()
      expect(strip.querySelector('.ds-panel-actions')).toBeNull()
      expect(document.querySelector('.bt-drawer-top button')).not.toBeNull()
      strip.querySelector('.bt-ptab-wrap')!.remove()
      await Promise.resolve()
      expect(strip.querySelector('.ds-panel-actions')).not.toBeNull()
    }
  } finally {
    dispose()
    if (show) Object.defineProperty(proto, 'showPopover', show)
    else Reflect.deleteProperty(proto, 'showPopover')
    if (hide) Object.defineProperty(proto, 'hidePopover', hide)
    else Reflect.deleteProperty(proto, 'hidePopover')
  }
})

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })

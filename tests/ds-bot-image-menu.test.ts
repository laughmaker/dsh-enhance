// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { nativeImageTarget, registerNativeImageMenu } from '../src/client/surfaces/ds-bot/native-image-menu.ts'

it('claims only conversation and workspace images, then removes its listener on unload', () => {
  document.body.innerHTML = `<div class="dsb-conversation-seat"><div class="dsb-chat"><div data-bt-flow><a href="https://example.com"><img id="chat" src="https://example.com/a.png"></a><img id="avatar" class="bt-mark-img" src="https://example.com/a.png"></div><img id="draft" src="https://example.com/a.png"></div></div><aside class="bt-panel"><div class="dsb-pv-image-shell"><div class="dsb-pv-image-actions"><button data-copy-state="idle">Copy</button><button>Save</button></div><img class="dsb-pv-image" id="preview" src="data:image/png;base64,AA=="></div></aside>`
  const chat = document.querySelector<HTMLImageElement>('#chat')!
  const preview = document.querySelector<HTMLImageElement>('#preview')!
  expect(nativeImageTarget(document, chat)?.preview).toBe(false)
  expect(nativeImageTarget(document, preview)?.copy?.textContent).toBe('Copy')
  expect(nativeImageTarget(document, document.querySelector('#draft'))).toBeUndefined()
  expect(nativeImageTarget(document, document.querySelector('#avatar'))).toBeUndefined()
  const cleanup: (() => void)[] = []
  const slot = vi.fn()
  registerNativeImageMenu({ effect: fn => cleanup.push(fn()), get: () => ({ createElement: vi.fn(), useState: vi.fn(), useEffect: vi.fn() }), slot }, document)
  expect(slot).toHaveBeenCalledWith(expect.objectContaining({ name: 'shell.overlay' }), expect.any(Function))
  const right = () => chat.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
  expect(right()).toBe(false)
  cleanup.forEach(fn => fn())
  expect(right()).toBe(true)
  document.body.replaceChildren()
})

it('navigates image menu items and dismisses with Tab or Escape', () => {
  document.body.innerHTML = `<div class="dsb-conversation-seat"><div class="dsb-chat"><div data-bt-flow><button id="trigger"><img src="data:image/png;base64,AA=="></button></div></div></div><div data-dsh-image-menu role="menu"><button>First</button><button>Second</button><button>Third</button></div>`
  const cleanup: (() => void)[] = []
  registerNativeImageMenu({ effect: fn => cleanup.push(fn()), get: () => ({ createElement: vi.fn(), useState: vi.fn(), useEffect: vi.fn() }), slot: vi.fn() }, document)
  const trigger = document.querySelector<HTMLButtonElement>('#trigger')!
  const image = trigger.querySelector('img')!
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('[data-dsh-image-menu] button')]
  const open = () => image.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }))
  const key = (name: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
  open(); buttons[0]!.focus()
  expect(key('ArrowDown')).toBe(false); expect(document.activeElement).toBe(buttons[1])
  key('End'); expect(document.activeElement).toBe(buttons[2])
  key('ArrowDown'); expect(document.activeElement).toBe(buttons[0])
  key('ArrowUp'); expect(document.activeElement).toBe(buttons[2])
  key('Home'); expect(document.activeElement).toBe(buttons[0])
  expect(key('Tab')).toBe(true)
  expect(key('ArrowDown')).toBe(true); expect(document.activeElement).toBe(buttons[0])
  open(); buttons[1]!.focus(); expect(key('Escape')).toBe(false); expect(document.activeElement).toBe(trigger)
  cleanup.forEach(fn => fn()); document.body.replaceChildren()
})

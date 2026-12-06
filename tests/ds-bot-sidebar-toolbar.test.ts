// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { installSidebarToolbar } from '../src/client/surfaces/ds-bot/sidebar-toolbar.ts'
import { nativeCss } from '../src/client/surfaces/ds-bot/chrome.ts'

const rect = (left: number, right: number) => ({ x: left, y: 0, left, top: 0, right, bottom: 30, width: right - left, height: 30, toJSON() {} }) as DOMRect
const wait = () => new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))

it('keeps the native macOS expanded toolbar in one row despite host caption spacing', () => {
  const rules = [...nativeCss.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
  const row = rules.find(([, selector]) => selector.includes('[data-ds-enhance-mac]') && selector.includes('.bt-leftcol:not([data-left="rail"]) .bt-side-top') && !selector.includes('> button'))
  expect(row?.[2]).toMatch(/margin-left:\s*0\s*!important/)
  expect(row?.[2]).toMatch(/padding-inline-start:\s*0\s*!important/)
  expect(row?.[2]).toMatch(/flex-wrap:\s*nowrap\s*!important/)
})

it('keeps the visible final toolbar button ten pixels from the sidebar and restores rail state', async () => {
  document.body.innerHTML = `<div class="bt-leftcol" data-left="open"><div class="bt-side"><div class="bt-side-top" style="--ds-sidebar-toolbar-shift:3px!important"><button>Search</button><button>Inbox</button><button id="new">New</button><button class="bt-side-collapse">Close</button></div></div></div>`
  const column = document.querySelector<HTMLElement>('.bt-leftcol')!
  const side = document.querySelector<HTMLElement>('.bt-side')!
  const row = document.querySelector<HTMLElement>('.bt-side-top')!
  const button = document.querySelector<HTMLElement>('#new')!
  let edge = 280, unshiftedRight = 280
  vi.spyOn(column, 'getBoundingClientRect').mockImplementation(() => rect(0, edge))
  vi.spyOn(button, 'getClientRects').mockReturnValue([rect(250, 280)] as unknown as DOMRectList)
  vi.spyOn(button, 'getBoundingClientRect').mockImplementation(() => rect(unshiftedRight - 30, unshiftedRight + (parseFloat(row.style.getPropertyValue('--ds-sidebar-toolbar-shift')) || 0)))
  const dispose = installSidebarToolbar(document)
  expect(row.style.getPropertyValue('--ds-sidebar-toolbar-shift')).toBe('-10px')
  edge = 420; unshiftedRight = 418; window.dispatchEvent(new Event('resize')); await wait()
  expect(row.style.getPropertyValue('--ds-sidebar-toolbar-shift')).toBe('-8px')
  column.dataset.left = 'rail'; side.classList.add('bt-rail'); await wait()
  expect(row.style.getPropertyValue('--ds-sidebar-toolbar-shift')).toBe('3px')
  expect(row.style.getPropertyPriority('--ds-sidebar-toolbar-shift')).toBe('important')
  dispose(); document.body.replaceChildren(); vi.restoreAllMocks()
})

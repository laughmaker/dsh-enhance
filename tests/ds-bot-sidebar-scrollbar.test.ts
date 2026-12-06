// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { installSidebarScrollbar } from '../src/client/surfaces/ds-bot/sidebar-scrollbar.ts'

const wait = () => new Promise<void>(resolve => window.requestAnimationFrame(() => resolve()))
const bounds = (right: number) => ({ x: 0, y: 0, left: 0, top: 0, right, bottom: 600, width: right, height: 600, toJSON() {} }) as DOMRect

it('aligns to measured shell padding and restores previous styles through rail and root changes', async () => {
  document.body.innerHTML = `<main id="chat"></main><div class="bt-leftcol" data-left="open" style="padding-right:12px"><div class="bt-side" style="padding-right:12px;--ds-sidebar-scroll-margin:-31px!important"><div class="bt-list"><div>one</div></div></div></div>`
  const column = document.querySelector<HTMLElement>('.bt-leftcol')!
  const side = document.querySelector<HTMLElement>('.bt-side')!
  const measureColumn = vi.spyOn(column, 'getBoundingClientRect').mockReturnValue(bounds(220))
  vi.spyOn(side, 'getBoundingClientRect').mockReturnValue(bounds(208))
  const dispose = installSidebarScrollbar(document)
  expect(side.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-24px')
  await wait()
  measureColumn.mockClear()
  for (let i = 0; i < 30; i++) document.querySelector('#chat')!.append(document.createElement('span'))
  document.querySelector('.bt-list')!.append(document.createElement('span'))
  await wait()
  expect(measureColumn).not.toHaveBeenCalled()
  side.classList.add('bt-rail')
  column.dataset.left = 'rail'
  await wait()
  expect(side.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-31px')
  expect(side.style.getPropertyPriority('--ds-sidebar-scroll-margin')).toBe('important')
  side.classList.remove('bt-rail')
  column.dataset.left = 'open'
  await wait()
  expect(side.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-24px')
  const replacement = column.cloneNode(true) as HTMLElement
  const newSide = replacement.querySelector<HTMLElement>('.bt-side')!
  newSide.style.setProperty('--ds-sidebar-scroll-margin', '-7px', 'important')
  vi.spyOn(replacement, 'getBoundingClientRect').mockReturnValue(bounds(420))
  vi.spyOn(newSide, 'getBoundingClientRect').mockReturnValue(bounds(420))
  column.replaceWith(replacement)
  await wait()
  expect(side.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-31px')
  expect(newSide.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-12px')
  newSide.style.setProperty('--ds-sidebar-scroll-margin', '-9px', 'important')
  await wait()
  expect(newSide.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-12px')
  dispose()
  dispose()
  expect(newSide.style.getPropertyValue('--ds-sidebar-scroll-margin')).toBe('-9px')
  expect(newSide.style.getPropertyPriority('--ds-sidebar-scroll-margin')).toBe('important')
})

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })

// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { apply } from '../src/client/ds-bot.ts'

it('aligns only the native untabbed settings header to the caption band', () => {
  document.documentElement.setAttribute('data-ds-enhance-mac', '')
  document.documentElement.setAttribute('data-windows-titlebar', '')
  document.documentElement.style.setProperty('--bt-titlebar-h', '52px')
  document.body.innerHTML = '<aside class="bt-panel" id="plain"><div class="bt-panel-view"><div class="bt-subhead" data-window-drag><button>Back</button></div></div></aside><aside class="bt-panel" id="tabs"><div class="bt-ptabs"></div><div class="bt-panel-view"><div class="bt-subhead"><button>Back</button></div></div></aside>'
  const cleanups: (() => void)[] = []
  try {
    apply({ effect: fn => cleanups.push(fn()) })
    const plain = document.querySelector<HTMLElement>('#plain')!
    const head = plain.querySelector<HTMLElement>('.bt-subhead')!
    const tabbed = document.querySelector<HTMLElement>('#tabs .bt-subhead')!
    expect(getComputedStyle(plain).paddingTop).toBe('0px')
    expect(getComputedStyle(head).height).toBe('52px')
    expect(getComputedStyle(tabbed).height).not.toBe('52px')
  } finally {
    cleanups.reverse().forEach(fn => fn())
    document.body.replaceChildren()
    document.documentElement.removeAttribute('data-ds-enhance-mac')
    document.documentElement.removeAttribute('data-windows-titlebar')
    document.documentElement.style.removeProperty('--bt-titlebar-h')
  }
})

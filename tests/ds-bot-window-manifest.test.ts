import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

it('declares the native DS Bot UI entry without replacing the DSH entries', () => {
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'))
  expect(pkg.dsBot.ui.entry).toBe('./lib/ds-bot.js')
  expect(pkg.files).toContain(pkg.dsBot.ui.entry.replace(/^\.\//, ''))
  expect(pkg.exports['./ds-bot'].default).toBe(pkg.dsBot.ui.entry)
  expect(pkg.dsh.client.platform).toBe('web')
  expect(pkg.dsh.bundle.patch).toBe('./cordis.patch.yml')
})

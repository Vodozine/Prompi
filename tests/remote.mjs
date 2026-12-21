import assert from 'node:assert/strict'
import { test } from 'node:test'
import { _electron as electron, chromium } from 'playwright'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Opt-in: this briefly listens on a private network with a disposable demo profile.
test('Phone and tablet operate the same desktop session', { timeout: 60000 }, async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'prompi-remote-'))
  const app = await electron.launch({ args: ['.', '--user-data-dir=' + profile] })
  let browser
  t.after(async () => {
    await browser?.close()
    await app.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  })
  browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined })
  const desktop = await app.firstWindow()
  const errors = []
  function monitor(page) {
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
  }
  monitor(desktop)
  await desktop.waitForSelector('#timeline .track')
  await desktop.click('#settings')
  assert.equal(await desktop.getAttribute('#serverToggle', 'aria-checked'), 'false')
  await desktop.click('#serverToggle')
  async function pair(width, height) {
    await desktop.waitForSelector('#pairCode[src]')
    await desktop.locator('#pairCode').evaluate((img) => img.decode())
    const url = await desktop.evaluate(async () => (await window.prompi.remoteServer('status')).url)
    const viewport = { width, height }
    const page = await browser.newPage({
      userAgent:
        width < 600
          ? 'Mozilla/5.0 (Linux; Android 15) Mobile'
          : 'Mozilla/5.0 (Macintosh; Intel Mac OS X) Mobile',
      viewport,
      screen: viewport,
      hasTouch: true,
      isMobile: true,
    })
    monitor(page)
    await page.goto(url)
    await page.waitForSelector('#connection', { state: 'hidden' })
    await desktop.waitForSelector('#invite')
    assert.equal(new URL(page.url()).hash, '')
    return page
  }
  const phone = await pair(390, 844)
  await desktop.click('#invite')
  const tablet = await pair(1024, 768)
  const devices = desktop.locator('#pairedDevices li')
  assert.match(await devices.nth(0).textContent(), /Android phone #1/)
  assert.match(await devices.nth(1).textContent(), /iPad #2/)
  assert.equal(await phone.textContent('#settings'), '#1')
  assert.equal(await tablet.textContent('#settings'), '#2')
  if (process.env.PROMPI_REMOTE_SHOTS) {
    assert.ok((await desktop.isHidden('#pairCode')) && (await desktop.isHidden('#network')))
    await desktop.mouse.move(20, 10)
    await desktop.locator('#preferences').screenshot({ path: '.vodo/shots/remote-settings.png' })
  }
  await desktop.click('#settingsClose')
  if (process.env.PROMPI_REMOTE_SHOTS) {
    await desktop.fill('#seek', '14')
    for (const [name, page] of [
      ['phone', phone],
      ['tablet', tablet],
    ]) {
      await page.waitForFunction(() => document.querySelector('#seek').value === '14')
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '.vodo/shots/remote-' + name + '.png' })
    }
  }
  assert.ok(await phone.isHidden('aside'))
  assert.ok(await tablet.isVisible('aside'))
  await phone.tap('#toggle')
  await desktop.waitForSelector('#toggle[title="Pause"]')
  await tablet.waitForSelector('#toggle[title="Pause"]')
  await tablet.tap('#toggle')
  await desktop.waitForSelector('#toggle[title="Play"]')
  await phone.waitForSelector('#toggle[title="Play"]')
  await phone.tap('#next')
  await tablet.waitForSelector('#current:has-text("Paper Planes")')
  await tablet.tap('#showTab')
  await desktop.waitForSelector('#showText')
  await tablet.tap('#expandScript')
  await tablet.fill('#showText', '# Night\n[Verse]\nLine\n[Chorus]\nNext')
  assert.equal(await desktop.inputValue('#showText'), '')
  await tablet.tap('#applyShow')
  await tablet.tap('#closeScript')
  await phone.waitForSelector('#current:has-text("Night")')
  await tablet.tap('#liveParts .jumpSection:has-text("Chorus")')
  await desktop.waitForFunction(() => document.querySelector('#seek').value === '3')
  await desktop.click('#faster')
  await phone.waitForSelector('#speed:has-text("19")')
  await desktop.click('#settings')
  await devices.first().getByRole('button').click()
  await phone.waitForSelector('#connection[open]:has-text("Scan a new code")')
  assert.equal(await phone.evaluate(() => sessionStorage.getItem('prompi')), null)
  assert.equal(await devices.count(), 1)
  assert.match(await devices.first().textContent(), /iPad #2/)
  await tablet.tap('#faster')
  await desktop.waitForSelector('#speed:has-text("20")')
  await desktop.click('#invite')
  const pairedAgain = await pair(390, 844)
  assert.equal(await pairedAgain.textContent('#settings'), '#3')
  await desktop.click('#serverToggle')
  await pairedAgain.waitForSelector('#connection[open]')
  await tablet.waitForSelector('#connection[open]')
  assert.deepEqual(errors, [])
})

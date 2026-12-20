import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('performer workflow on desktop', { timeout: 60000 }, async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'prompi-test-'))
  const executablePath = process.env.PROMPI_BINARY
  const args = ['--user-data-dir=' + profile]
  if (!executablePath) args.unshift('.')
  const app = await electron.launch({ executablePath, args })
  t.after(async () => {
    await app.close()
    await rm(profile, { recursive: true, force: true, maxRetries: 3 })
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(12000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const key = (k) => page.keyboard.press(k)
  const click = (s) => page.locator(s).click()
  const text = (s) => page.locator(s).textContent()
  const current = () => text('#current')
  const pos = async () => Number(await page.locator('#seek').inputValue())
  await page.waitForSelector('.track')
  await page.waitForFunction(() => document.hasFocus())
  await page.evaluate(() => document.fonts.ready)
  assert.equal(await page.title(), 'Prompi!')
  assert.equal(await page.getAttribute('.brand .wordmark', 'alt'), 'Promp!')
  await page.locator('.brand img, .software img').evaluateAll((images) =>
    Promise.all(images.map((image) => image.decode())),
  )
  if (process.env.PROMPI_SCREENSHOT) {
    await page.locator('#seek').fill('14')
    await page.locator('#seek').blur()
    await page.screenshot({ path: process.env.PROMPI_SCREENSHOT })
    await key('Home')
  }
  assert.equal(await current(), 'Northern Lights')
  await click('#settings')
  await page.waitForFunction(() =>
    document.querySelector('#installedVersion').textContent.startsWith('Prompi '),
  )
  assert.equal(
    await text('#installedVersion'),
    'Prompi ' + (await app.evaluate(({ app }) => app.getVersion())),
  )
  assert.equal(await text('#updateAction'), 'Check for updates')
  await key('Escape')
  assert.ok(await page.isHidden('#preferences'))
  await click('#collapse')
  await page.waitForFunction(() => document.querySelector('#reader').clientWidth > innerWidth * 0.9)
  await click('#collapse')
  await click('#down')
  await page.waitForFunction(() => +document.querySelector('#seek').value === 1)
  await click('#tvTab')
  assert.equal(await text('#txState'), 'Local')
  assert.ok(await page.isDisabled('#txCue'))
  assert.ok(await page.isDisabled('#txBlackout'))
  await page.fill('#txHeight', '44')
  await click('#txCenter')
  await click('#txGuide')
  assert.equal(await page.isVisible('#guide'), false)
  assert.equal(await page.locator('#lyrics').evaluate((el) => el.style.textAlign), 'center')
  await click('#format')
  assert.equal(await page.inputValue('#height'), '44')
  await key('Escape')
  await page.fill('#txHeight', '33')
  await click('#txCenter')
  await click('#txGuide')
  await click('#setTab')
  assert.equal(await current(), 'Northern Lights')
  assert.equal(await pos(), 1)
  await click('#up')
  await page.waitForFunction(() => +document.querySelector('#seek').value === 0)
  assert.equal(await page.isVisible('#message'), false)
  await click('#output')
  await page.waitForSelector('#displayList button:disabled')
  assert.match(await text('#displayList'), /Operator/)
  const operator = await app.evaluate(
    ({ screen, BrowserWindow }) =>
      screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds()).id,
  )
  await assert.rejects(
    page.evaluate((id) => window.prompi.output(id), operator),
    /separate/,
  )
  await key('Escape')
  if (process.env.PROMPI_CHECK_OUTPUT) await checkOutput(app, page)
  await key('Space')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0.05)
  await page
    .locator('.track')
    .nth(3)
    .dragTo(page.locator('.track').nth(1), { targetPosition: { x: 50, y: 5 } })
  assert.equal(await text('#following'), 'Into the Blue')
  assert.equal(await current(), 'Northern Lights')
  await key('Space')
  assert.ok((await pos()) > 0.05)
  await key('PageDown')
  assert.equal(await current(), 'Into the Blue')
  await key('ArrowDown')
  await page.waitForFunction(() => {
    const value = +document.querySelector('#seek').value
    return value > 0 && value < 1
  })
  await key('ArrowDown')
  await key('ArrowDown')
  await page.waitForFunction(() => +document.querySelector('#seek').value === 3)
  await key('ArrowUp')
  await page.waitForFunction(() => +document.querySelector('#seek').value === 2)
  await key('ArrowDown')
  await key('Home')
  await page.waitForTimeout(400)
  assert.equal(await pos(), 0)
  await click('#toggle')
  await key('ArrowDown')
  // Wait for auto-scroll to carry the script beyond the manual step before pausing.
  await page.waitForFunction(() => +document.querySelector('#seek').value > 1.2)
  await click('#toggle')
  const before = await pos()
  await page.locator('.track').first().click({ button: 'right' })
  await click('#menu button:has-text("Play next")')
  assert.equal(await text('#following'), 'Northern Lights')
  assert.equal(await pos(), before)
  await click('#controls')
  if (process.env.PROMPI_CHECK_MIDI) {
    await click('#midi')
    await page.waitForFunction(
      () =>
        document.querySelector('#ports').textContent.length > 0 ||
        !document.querySelector('#midi').checked,
    )
    assert.ok(await page.isChecked('#midi'), await text('#toast'))
    await click('#midi')
  }
  await click('#solo')
  await key('ArrowDown')
  assert.match(await text('#signal'), /Next song/)
  assert.equal(await current(), 'Into the Blue')
  await page.locator('#bindings .listen').first().click()
  await key('q')
  await click('#confirm')
  await key('q')
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
  await key('ArrowUp')
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Play')
  await key('ArrowDown')
  assert.equal(await current(), 'Northern Lights')
  await click('#add')
  await page.fill('#name', 'Þoka')
  await page.fill('#text', '[Intro]\n<iframe>\nHello')
  await key('Space')
  await click('#confirm')
  assert.equal(await current(), 'Þoka')
  assert.equal(await page.locator('iframe').count(), 0)
  await click('#mirror')
  assert.equal(await page.locator('#feed').evaluate((el) => el.style.transform), 'scaleX(-1)')
  await click('#orientation')
  await click('#orientations button:has-text("Rotate 180")')
  await page.fill('#safeArea', '5')
  await key('Escape')
  await click('#stage')
  await page.waitForSelector('body.stage')
  await page.waitForTimeout(600)
  assert.deepEqual(await page.locator('#feed').evaluate((el) => [el.style.transform, el.style.scale]), [
    'rotate(180deg)',
    '0.9',
  ])
  await key('Escape')
  await page.waitForSelector('body:not(.stage)')
  await page.waitForTimeout(600)
  await page.setInputFiles('#scripts', [
    { name: 'A.txt', mimeType: 'text/plain', buffer: Buffer.from('A') },
    { name: 'B.md', mimeType: 'text/plain', buffer: Buffer.from('B') },
  ])
  await page.waitForSelector('.track:nth-child(10)')
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1500
    canvas.height = 900
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  })
  const banner = page.locator('#bannerImage')
  const chooser = page.waitForEvent('filechooser')
  await click('#files')
  await click('#menu button:has-text("Choose banner image")')
  await (await chooser).setFiles({
    name: 'Lights.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(photo, 'base64'),
  })
  await page.waitForFunction(() => document.querySelector('#bannerImage').naturalWidth === 1200)
  const background = await banner.getAttribute('src')
  assert.match(background, /^data:image\/webp;base64,/)
  assert.equal(await page.locator('.track').count(), 10)
  await page.reload()
  await page.waitForSelector('.track:nth-child(10)')
  assert.equal(await banner.getAttribute('src'), background)
  assert.equal(await current(), 'Þoka')
  assert.equal(await page.getAttribute('#mirror', 'aria-pressed'), 'true')
  assert.deepEqual(await page.locator('#feed').evaluate((el) => [el.style.transform, el.style.scale]), [
    'rotate(180deg)',
    '0.9',
  ])
  await click('#orientation')
  await click('#resetGlass')
  await key('Escape')
  assert.deepEqual(await page.locator('#feed').evaluate((el) => [el.style.transform, el.style.scale]), [
    '',
    '',
  ])
  await key('q')
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
  await key('q')
  const file = join(profile, 'roundtrip.prompi')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, file)
  await click('#files')
  await click('#menu button:has-text("Export")')
  await page.waitForSelector('#toast:has-text("exported")')
  const exported = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(exported.songs.length, 10)
  assert.equal(exported.banner, background)
  await click('#files')
  await click('#menu button:has-text("New setlist")')
  await page.fill('#name', 'Encore')
  await click('#confirm')
  assert.ok(await page.isVisible('#empty'))
  assert.ok(await banner.isHidden())
  await page.setInputFiles('#project', file)
  await click('#confirm')
  await page.waitForSelector('.track:nth-child(10)')
  assert.equal(await banner.getAttribute('src'), background)
  await click('#files')
  await click('#menu button:has-text("Restore default banner")')
  assert.ok(await banner.isHidden())
  await click('#ruler button:nth-child(3)')
  assert.equal(await current(), 'Paper Planes')
  await click('#format')
  await click('#centered')
  await key('Escape')
  await click('#speed')
  await page.locator('#rate').fill('38')
  await key('Escape')
  assert.match(await text('#speed'), /38/)
  await key('Home')
  await key('ArrowUp')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  await key('ArrowUp')
  await key('Home')
  assert.equal(await pos(), 0)
  assert.deepEqual(errors, [])
})

async function checkOutput(app, page) {
  const click = (selector) => page.locator(selector).click()
  const key = (k) => page.keyboard.press(k)
  const displays = await app.evaluate(({ screen, BrowserWindow }) => {
    const operator = screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds())
    return { operator: operator.id, other: screen.getAllDisplays().find((d) => d.id !== operator.id) }
  })
  assert.ok(displays.other, 'This test requires a second extended display')

  async function start(button = '#output') {
    await click(button)
    const opened = app.waitForEvent('window', { timeout: 5000 })
    await page.locator('#displayList button:enabled').first().click()
    const output = await opened
    output.setDefaultTimeout(4000)
    await output.waitForSelector('#lyrics .cue')
    await page.waitForSelector('#output.live')
    return output
  }
  await click('#tvTab')
  const output = await start('#txDisplay')
  assert.equal(await page.textContent('#txState'), 'Live')
  await click('#settings')
  await click('#updateAction')
  assert.match(await page.textContent('#updateStatus'), /Stop playback and presenter output/)
  await key('Escape')
  assert.match(await page.textContent('#txInfo'), /×/)
  const bounds = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((w) => w.webContents.getURL().endsWith('output.html'))
      .getBounds(),
  )
  assert.deepEqual(bounds, displays.other.bounds)
  assert.equal(await output.locator('button, input, nav, header, footer, #toast').count(), 0)
  assert.equal(await output.evaluate(() => typeof window.prompi), 'undefined')
  assert.equal(await output.textContent('#lyrics'), await page.textContent('#lyrics'))
  assert.equal(await page.evaluate(() => document.hasFocus()), true)
  await key('Space')
  await output.waitForFunction(() => {
    const lyrics = document.querySelector('#lyrics')
    const style = getComputedStyle(lyrics)
    return -new DOMMatrix(style.transform).m42 > parseFloat(style.fontSize)
  })
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0.12)
  await key('Space')
  const paused = await page.locator('#seek').inputValue()
  const checkPosition = (pos) =>
    output.waitForFunction((pos) => {
      const lyrics = document.querySelector('#lyrics')
      const line = lyrics.children[0]
      const y = -new DOMMatrix(getComputedStyle(lyrics).transform).m42
      return (
        Math.abs((y - parseFloat(getComputedStyle(lyrics).fontSize) * 0.755) / line.offsetHeight - pos) <
        0.002
      )
    }, Number(pos))
  await checkPosition(paused)
  await key('Home')
  await checkPosition(0)
  await key('ArrowDown')
  for (const view of [page, output]) {
    await view.waitForFunction(() => {
      const lyrics = document.querySelector('#lyrics')
      const style = getComputedStyle(lyrics)
      const y = -new DOMMatrix(style.transform).m42 - parseFloat(style.fontSize) * 0.755
      return y > 1 && y < lyrics.children[0].offsetHeight - 1
    })
  }
  await checkPosition(1)
  await page.waitForFunction(() => Number(document.querySelector('#seek').value) === 1)
  await page.locator('#seek').fill(paused)
  await checkPosition(paused)
  await click('#txCue')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'messageText')
  assert.equal(await page.inputValue('#messageDuration'), '10')
  await page.selectOption('#messageDuration', '0')
  await page.keyboard.type('One more chorus')
  await key('Enter')
  await output.waitForSelector('#bubble')
  assert.equal(await output.textContent('#bubble'), 'One more chorus')
  await click('#setTab')
  assert.equal(await page.locator('#seek').inputValue(), paused)
  await checkPosition(paused)
  if (process.env.PROMPI_SCREENSHOT) {
    await page.waitForFunction(() => document.querySelector('#toggle .icon').getBBox().width > 0)
    await page.screenshot({ path: 'docs/operator.png' })
    await output.screenshot({ path: 'docs/performer.png' })
  }
  await click('#mirror')
  await output.waitForFunction(() => document.querySelector('#feed').style.transform === 'scaleX(-1)')
  assert.equal(await output.locator('#feed #bubble').evaluate((b) => b.style.transform), '')
  assert.equal(await page.evaluate(() => document.querySelector('#feed').style.transform), '')
  await click('#mirror')
  await click('#orientation')
  await page.fill('#safeArea', '5')
  for (const [name, transform] of [
    ['Flip vertically', 'scaleY(-1)'],
    ['Rotate 180', 'rotate(180deg)'],
    ['Mirror horizontally', 'scaleX(-1)'],
    ['Normal', ''],
  ]) {
    await click('#orientations button:has-text("' + name + '")')
    await output.waitForFunction((transform) => {
      const el = document.querySelector('#feed')
      return el.style.transform === transform && el.style.scale === '0.9'
    }, transform)
    assert.deepEqual(
      await page.locator('#feed').evaluate((el) => [el.style.transform, el.style.scale]),
      ['', ''],
    )
    const [guide, bubble, feed] = await output.evaluate(() =>
      ['guide', 'bubble', 'feed'].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect()
        return { center: (r.y + r.height / 2) / innerHeight, width: r.width / innerWidth }
      }),
    )
    const flip = transform === 'scaleY(-1)' || transform === 'rotate(180deg)'
    assert.ok(Math.abs(guide.center - (flip ? 0.653 : 0.347)) < 0.002)
    assert.ok(flip ? bubble.center < 0.25 : bubble.center > 0.75)
    assert.ok(Math.abs(feed.width - 0.9) < 0.002)
    await checkPosition(paused)
  }
  await click('#resetGlass')
  await key('Escape')
  await output.waitForFunction(() => !document.querySelector('#feed').style.scale)
  await click('#format')
  await page.locator('#height').fill('65')
  await output.waitForSelector('#bubble.above')
  await page.locator('#height').fill('33')
  await output.waitForSelector('#bubble:not(.above)')
  await key('Escape')
  await key('Space')
  await click('#message')
  await page.keyboard.type('Finish after this verse <b>')
  await page.waitForFunction((pos) => +document.querySelector('#seek').value > pos + 0.1, Number(paused))
  assert.equal(await output.textContent('#bubble'), 'One more chorus')
  await click('#sendMessage')
  await output.waitForFunction(
    () => document.querySelector('#bubble').textContent === 'Finish after this verse <b>',
  )
  assert.equal(await output.locator('#bubble b').count(), 0)
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
  await key('Space')
  await click('#clearMessage')
  await output.waitForSelector('#bubble', { state: 'hidden' })
  await click('#message')
  await page.selectOption('#messageDuration', '5')
  await page.fill('#messageText', 'W'.repeat(120))
  await key('Enter')
  await output.waitForSelector('#bubble')
  assert.ok(
    await output
      .locator('#bubble')
      .evaluate((b) => b.clientHeight <= innerHeight * 0.28 && b.scrollWidth <= b.clientWidth),
  )
  await output.waitForSelector('#bubble', { state: 'hidden', timeout: 7000 })
  assert.equal(await page.isVisible('#clearMessage'), false)
  await click('#message')
  await page.fill('#messageText', 'Hold')
  await key('Enter')
  await output.waitForSelector('#bubble')
  await click('#tvTab')
  await click('#txBlackout')
  assert.equal(await page.textContent('#txState'), 'Blank')
  assert.ok(await page.isDisabled('#txCue'))
  await click('#setTab')
  assert.ok(await page.isDisabled('#message'))
  await output.waitForSelector('#reader', { state: 'hidden' })
  const blankedAt = Number(await page.locator('#seek').inputValue())
  await key('Space')
  await page.waitForFunction((pos) => +document.querySelector('#seek').value > pos + 0.1, blankedAt)
  await key('Space')
  assert.equal(await output.isVisible('#reader'), false)
  await key('PageDown')
  await key('ArrowDown')
  await click('#blackout')
  await output.waitForSelector('#reader')
  assert.equal(await output.isVisible('#bubble'), false)
  await checkPosition(1)
  assert.equal(await output.textContent('#lyrics'), await page.textContent('#lyrics'))
  await click('#format')
  await click('#showGuide')
  await output.waitForSelector('#guide', { state: 'hidden' })
  await click('#showGuide')
  await key('Escape')
  await key('PageUp')
  await click('#message')
  await page.fill('#messageText', 'End of set')
  await key('Enter')
  await output.waitForSelector('#bubble')
  await click('#output')
  await click('#stopOutput')
  await page.waitForSelector('#blackout', { state: 'hidden' })
  assert.equal(await page.isVisible('#message'), false)
  assert.equal(output.isClosed(), true)
  const again = await start()
  assert.equal(await again.isVisible('#bubble'), false)
  // Exercise Electron's display change handler without changing OS display settings.
  await app.evaluate(({ screen }, id) => {
    const original = screen.getAllDisplays
    screen.getAllDisplays = () => original.call(screen).filter((d) => d.id !== id)
    try {
      screen.emit('display-removed', {}, { id })
    } finally {
      screen.getAllDisplays = original
    }
  }, displays.other.id)
  await page.waitForSelector('#blackout', { state: 'hidden' })
  assert.equal(again.isClosed(), true)
  assert.match(await page.textContent('#toast'), /Output stopped/)
}

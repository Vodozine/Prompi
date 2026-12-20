import assert from 'node:assert/strict'
import { test } from 'node:test'
import { _electron as electron } from 'playwright'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test(
  'Full Show live edits, independent arrows, image imports and export',
  { timeout: 60000 },
  async (t) => {
    const profile = await mkdtemp(join(tmpdir(), 'prompi-show-'))
    const executablePath = process.env.PROMPI_BINARY
    const args = ['--user-data-dir=' + profile]
    if (!executablePath) args.unshift('.')
    const app = await electron.launch({ executablePath, args })
    t.after(async () => {
      await app.close()
      await rm(profile, { recursive: true, force: true, maxRetries: 3 })
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const click = (selector) => page.locator(selector).click()
    const position = async () => Number(await page.inputValue('#seek'))
    await page.waitForSelector('.track')
    await page.fill('#seek', '7.25')
    await page.locator('.track.active').click({ button: 'right' })
    await click('#menu button:has-text("Open in Full Show")')
    assert.equal(await position(), 7.25)
    assert.ok(await page.isHidden('#next'))
    const initial = await page.inputValue('#showText')
    await click('#findLine')
    assert.equal(await page.evaluate(() => String(window.getSelection())), initial.split('\n')[7])
    let output
    if (process.env.PROMPI_CHECK_OUTPUT) {
      await click('#output')
      const opened = app.waitForEvent('window')
      await page.locator('#displayList button:enabled').first().click()
      output = await opened
      await output.waitForSelector('#lyrics .cue')
    }
    const views = [page, output].filter(Boolean)
    await click('#toggle')
    await page.fill('#showText', '[Welcome]\n' + initial)
    await page.keyboard.press('End')
    await page.keyboard.press('Space')
    await page.keyboard.press('f')
    for (const view of views) assert.doesNotMatch(await view.textContent('#lyrics'), /Welcome/)
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    const before = await position()
    await page.keyboard.press('Control+Enter')
    await page.waitForFunction((p) => +document.querySelector('#seek').value >= p + 1, before)
    for (const view of views) await view.waitForSelector('#lyrics .cue:has-text("Welcome")')
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await click('#tvTab')
    await click('#showTab')
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await click('#toggle')
    const paused = await position()
    await page.keyboard.press('PageDown')
    assert.equal(await position(), paused)
    await click('#setTab')
    assert.equal(await position(), 7.25)
    assert.doesNotMatch(await page.textContent('#lyrics'), /Welcome/)
    await click('#showTab')
    assert.equal(await position(), paused)
    await click('#format')
    await page.selectOption('#border', 'box')
    await click('#arrowsOnly')
    await page.fill('#arrowSize', '40')
    await page.fill('#arrowColor', '#ff9900')
    for (const view of views) {
      await view.waitForFunction(() => {
        const guide = document.querySelector('#guide')
        const arrow = getComputedStyle(guide, '::before')
        return (
          guide.dataset.border === 'none' &&
          guide.style.getPropertyValue('--fill') === '0%' &&
          arrow.borderTopWidth === '20px' &&
          arrow.borderLeftColor === 'rgb(255, 153, 0)'
        )
      })
    }
    await click('#arrowsOnly')
    assert.equal(await page.getAttribute('#guide', 'data-border'), 'box')
    await click('#arrowsOnly')
    await page.keyboard.press('Escape')
    const parts = page.locator('#sectionList .track')
    const order = () => page.locator('#sectionList .trackname').allTextContents()
    await page.fill(
      '#showText',
      '# One\n[Verse]\nLine A\n[Chorus]\nLine B\n[Bridge]\nLine C\n# Two\n[Intro]\nMore',
    )
    await click('#applyShow')
    await page.fill('#seek', '4.1')
    await click('#toggle')
    await click('#sections')
    assert.deepEqual(await order(), ['Verse', 'Chorus', 'Bridge'])
    await parts.nth(1).dragTo(parts.first(), { targetPosition: { x: 50, y: 4 } })
    assert.deepEqual(await order(), ['Chorus', 'Verse', 'Bridge'])
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    assert.ok((await position()) >= 2.1 && (await position()) < 3.9)
    for (const view of views)
      await view.waitForFunction(
        () => document.querySelector('#lyrics div:nth-child(3)')?.textContent === 'Line B',
      )
    await page.keyboard.press('Escape')
    await click('#toggle')
    await click('#tvTab')
    await click('#sections')
    await parts.last().locator('[title="Play next"]').click()
    assert.deepEqual(await order(), ['Chorus', 'Bridge', 'Verse'])
    await page.keyboard.press('Escape')
    await click('#showTab')
    assert.match(await page.inputValue('#showText'), /Line C\n\[Verse\]\nLine A\n# Two/)
    await page.fill(
      '#showText',
      '# First\nOne\n[Verse]\nTwo\n# Second\nThree\nFour\n# Third\nFive\nSix',
    )
    await click('#applyShow')
    const titles = () => page.locator('#chapters .trackname').allTextContents()
    assert.deepEqual(await titles(), ['First', 'Second', 'Third'])
    await page.fill('#seek', '5.1')
    await click('#toggle')
    const rows = page.locator('#chapters .track')
    await rows.nth(1).dragTo(rows.first(), { targetPosition: { x: 50, y: 4 } })
    assert.deepEqual(await titles(), ['Second', 'First', 'Third'])
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    assert.ok((await position()) >= 1.1 && (await position()) < 3)
    for (const view of views) {
      await view.waitForFunction(
        () => document.querySelector('#lyrics div')?.textContent === 'Second',
      )
      assert.equal(await view.locator('#lyrics div').nth(1).textContent(), 'Three')
    }
    await click('#toggle')
    await rows.nth(2).click({ button: 'right' })
    await click('#menu button:has-text("Play next")')
    assert.deepEqual(await titles(), ['Second', 'Third', 'First'])
    await page.keyboard.press('PageDown')
    assert.equal(await position(), 3)
    await rows.first().locator('.pick').focus()
    await page.keyboard.press('Alt+ArrowDown')
    assert.deepEqual(await titles(), ['Third', 'Second', 'First'])
    assert.equal(await position(), 0)
    await page.fill('#seek', '1')
    await click('#addChapter')
    await page.fill('#chapterName', 'Extra')
    await click('#confirm')
    assert.deepEqual(await titles(), ['Third', 'Extra', 'Second', 'First'])
    assert.equal(await position(), 2)
    await page.reload()
    await page.waitForSelector('#chapters .track')
    assert.deepEqual(await titles(), ['Third', 'Extra', 'Second', 'First'])
    if (output) {
      await click('#output')
      const opened = app.waitForEvent('window')
      await page.locator('#displayList button:enabled').first().click()
      output = await opened
      views[1] = output
    }
    await click('#setTab')
    const images = []
    for (const ext of ['png', 'jpeg']) {
      const mimeType = 'image/' + ext
      const data = await page.evaluate((type) => {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 320
        canvas.getContext('2d').fillText('Intro', 20, 80)
        return canvas.toDataURL(type).split(',')[1]
      }, mimeType)
      images.push({ name: 'Intro.' + ext, mimeType, buffer: Buffer.from(data, 'base64') })
    }
    await page.setInputFiles('#scripts', images)
    await page.waitForSelector('.track:nth-child(9)')
    await click('.track:nth-child(9) .pick')
    assert.equal(await page.textContent('#pdfView'), 'Image ▾')
    assert.equal(
      await page.locator('#lyrics img').evaluate((img) => getComputedStyle(img).filter),
      'none',
    )
    await click('#showTab')
    await page.setInputFiles('#scripts', images[0])
    await click('#confirm')
    for (const view of views) {
      await view.waitForFunction(() => document.querySelector('#lyrics img')?.naturalWidth === 640)
    }
    if (output) {
      await click('#output')
      await click('#stopOutput')
    }
    await page.fill('#showText', 'New transcript\nSecond line')
    await click('#applyShow')
    const file = join(profile, 'one.prompi')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    }, file)
    await click('#exportShow')
    await page.waitForSelector('#toast:has-text("exported")')
    const saved = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(saved.songs.length, 1)
    assert.equal(saved.songs[0].image, true)
    await page.reload()
    await page.waitForSelector('#showText')
    assert.match(await page.textContent('#lyrics'), /New transcript/)
    assert.equal(await page.getAttribute('#guide', 'data-border'), 'none')
    assert.equal(
      await page.locator('#guide').evaluate((g) => g.style.getPropertyValue('--arrow-size')),
      '40px',
    )
    await click('#newShow')
    await click('#confirm')
    await page.fill('#showText', 'A blank show')
    await click('#applyShow')
    assert.equal(await page.textContent('#lyrics'), 'A blank show')
    await click('#setTab')
    await page.setInputFiles('#project', file)
    await click('#confirm')
    assert.match(await page.textContent('#lyrics'), /New transcript/)
    await click('#pdfView')
    await click('#menu button:has-text("Original image")')
    await page.waitForSelector('#lyrics img')
    await click('#setTab')
    assert.equal(await page.locator('.track').count(), 9)
    await page.locator('#timeline .track .pick').first().click()
    await page.fill('#seek', '13.25')
    await click('#sections')
    await parts.nth(2).locator('.pick').focus()
    await page.keyboard.press('Alt+ArrowUp')
    assert.equal(await position(), 7.25)
    assert.deepEqual(await order(), ['Verse 1', 'Chorus', 'Verse 2', 'Bridge', 'Chorus'])
    await page.keyboard.press('Escape')
    await click('#stage')
    await page.waitForSelector('body.stage')
    await page.waitForTimeout(600)
    await page.mouse.move(300, 150)
    await click('#stageSections')
    await parts.nth(1).locator('[title="Move down"]').click()
    assert.equal(await position(), 13.25)
    await page.keyboard.press('Escape')
    await page.waitForSelector('body.stage #sectionPanel', { state: 'hidden' })
    await page.keyboard.press('Escape')
    await page.waitForSelector('body:not(.stage)')
    assert.deepEqual(errors, [])
  },
)

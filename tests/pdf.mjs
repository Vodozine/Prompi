import assert from 'node:assert/strict'
import { test } from 'node:test'
import { _electron as electron } from 'playwright'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Produce real PDF documents without a network dependency or a binary fixture.
async function fixture(app, scan) {
  const data = await app.evaluate(async ({ BrowserWindow }, scan) => {
    const win = new BrowserWindow({ show: false })
    try {
      const score = `<style>
        body { font: bold 34px sans-serif; margin: 0 32px; }
        p { color: #476432; font-size: 24px; margin: 20px 0; }
        section { break-before: page; }
      </style>
      <p>VERSE</p>We took the long way home<br>Past the last of the streetlights<br>
      The radio was fading out<br>You were singing every line
      <section><p>CHORUS</p>Oh, the northern lights<br>Rolling like a wave<br>
      I can feel the whole world turning<br>When you say my name</section>`
      await win.loadURL(
        'data:text/html;charset=utf-8,' +
          encodeURIComponent(scan ? '<canvas width="700" height="300"></canvas>' : score),
      )
      if (scan)
        await win.webContents.executeJavaScript(`{
        const ctx = document.querySelector('canvas').getContext('2d')
        ctx.font = 'bold 48px sans-serif'
        ctx.fillText('Instrumental break', 30, 150)
      }`)
      return (await win.webContents.printToPDF({ printBackground: true })).toString('base64')
    } finally {
      win.destroy()
    }
  }, scan)
  return {
    name: scan ? 'Scan.pdf' : 'Song.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(data, 'base64'),
  }
}

test(
  'PDF page scroll, guide styles, editable text, scans and setlist round trip',
  { timeout: 60000 },
  async (t) => {
    const profile = await mkdtemp(join(tmpdir(), 'prompi-pdf-'))
    const executablePath = process.env.PROMPI_BINARY
    const args = ['--user-data-dir=' + profile]
    if (!executablePath) args.unshift('.')
    const app = await electron.launch({ args, executablePath })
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
      if (['error', 'warning'].includes(msg.type()) || msg.text().includes('Warning'))
        console.log(msg.text())
    })
    const click = (s) => page.locator(s).click()
    const key = (k) => page.keyboard.press(k)
    await page.waitForSelector('.track')
    await page.waitForFunction(() => document.hasFocus())
    const score = await fixture(app, false)
    const scan = await fixture(app, true)
    await click('#files')
    await click('#menu button:has-text("New setlist")')
    await page.fill('#name', 'PDF rehearsal')
    await click('#confirm')
    await page.setInputFiles('#scripts', [score, scan])
    await page.waitForFunction(
      () => /Imported|^(?!Preparing).+/.test(document.querySelector('#toast').textContent),
      null,
      { timeout: 15000 },
    )
    assert.match(await page.textContent('#toast'), /Imported 2/)
    await page.waitForFunction(
      () =>
        document.querySelectorAll('#lyrics img').length === 2 &&
        [...document.querySelectorAll('img[src]')].every((i) => i.naturalWidth > 0),
    )
    const first = page.locator('#lyrics img').first()
    const second = page.locator('#lyrics img').last()
    const before = await first.boundingBox()
    assert.ok(Math.abs(before.y + before.height - (await second.boundingBox()).y) < 1)
    await page.fill('#seek', '2.5')
    await click('#settings')
    await page.check('#enableVisuals')
    await click('#settingsClose')
    await click('#dashboard')
    await page.waitForSelector('#vsReader #lyrics.pages img')
    assert.equal(await page.inputValue('#seek'), '2.5')
    await click('#vsClose')
    assert.equal(await page.inputValue('footer #seek'), '2.5')
    await page.fill('#seek', '0')
    let output
    if (process.env.PROMPI_CHECK_OUTPUT) {
      await click('#output')
      const opened = app.waitForEvent('window')
      await page.locator('#displayList button:enabled').first().click()
      output = await opened
      await output.waitForSelector('#lyrics img:nth-child(2)')
    }
    await click('#format')
    await page.selectOption('#border', 'round')
    await page.fill('#thickness', '4')
    await page.fill('#bandHeight', '140')
    await page.fill('#intensity', '17')
    await page.fill('#guideColor', '#ffbb66')
    await click('#arrows')
    for (const view of [page, output].filter(Boolean)) {
      await view.waitForFunction(() => {
        const guide = document.querySelector('#guide')
        const css = getComputedStyle(guide)
        return (
          css.borderTopWidth === '4px' &&
          css.borderTopColor === 'rgb(255, 187, 102)' &&
          css.borderRadius === '16px' &&
          !guide.classList.contains('arrows')
        )
      })
    }
    await click('#highlight')
    assert.equal(
      await page.locator('#guide').evaluate((g) => getComputedStyle(g).getPropertyValue('--fill')),
      '0%',
    )
    await click('#highlight')
    await key('Escape')
    const seek = page.locator('#seek')
    const end = Number(await seek.getAttribute('max'))
    const boundary = (end * before.height) / (before.height + (await second.boundingBox()).height)
    await seek.fill(String(boundary))
    await click('#orientation')
    await click('#orientations button:has-text("Flip vertically")')
    await page.fill('#safeArea', '8')
    const view = output || page
    await view.waitForFunction(() => {
      const feed = document.querySelector('#feed')
      return feed.style.transform === 'scaleY(-1)' && feed.style.scale === '0.84'
    })
    const gap = await view.evaluate(() => {
      const guide = document.querySelector('#guide').getBoundingClientRect()
      const page2 = document.querySelector('#lyrics img:nth-child(2)').getBoundingClientRect()
      return page2.bottom - (guide.y + guide.height / 2)
    })
    assert.ok(Math.abs(gap) < 1, 'Flipped PDF boundary stays on the reading guide')
    await click('#resetGlass')
    await key('Escape')
    await seek.fill(String(boundary - 0.1))
    await seek.blur()
    await key('Space')
    // Wait for the rendered page edge to clear the guide, including subpixel rounding.
    await page.waitForFunction((pos) => {
      const guide = document.querySelector('#guide').getBoundingClientRect()
      const page2 = document.querySelector('#lyrics img:nth-child(2)').getBoundingClientRect()
      return (
        +document.querySelector('#seek').value > pos && page2.top < guide.y + guide.height / 2 - 1
      )
    }, boundary)
    await key('Space')
    assert.ok((await second.boundingBox()).y < before.y)
    await key('ArrowDown')
    await page.waitForFunction(
      (pos) => +document.querySelector('#seek').value >= pos + 0.95,
      boundary,
    )
    if (output) {
      await output.waitForFunction(
        () =>
          document.querySelectorAll('#lyrics img')[1].getBoundingClientRect().top <
          innerHeight * 0.33,
      )
    }
    if (process.env.PROMPI_PDF_SCREENSHOT) {
      await seek.fill(String(boundary + 2.4))
      await seek.blur()
      await page.screenshot({ path: 'docs/pdf.png' })
      await click('#format')
      await page.screenshot({ path: 'docs/guide.png' })
      await key('Escape')
    }
    await click('#pdfView')
    await click('#menu button:has-text("Editable text")')
    assert.match(await page.textContent('#lyrics'), /Rolling like a wave/)
    assert.equal(await page.locator('#lyrics img').count(), 0)
    if (output) {
      await output.waitForSelector('#lyrics div')
      await click('#output')
      await click('#stopOutput')
    }
    await key('PageDown')
    await page.waitForSelector('#lyrics img')
    await click('#pdfView')
    assert.ok(await page.locator('#menu button:has-text("Editable text")').isDisabled())
    await key('Escape')
    await page.reload()
    await page.waitForSelector('#lyrics img')
    assert.equal(await page.getAttribute('#guide', 'data-border'), 'round')
    const file = join(profile, 'pdf.prompi')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath })
    }, file)
    await click('#files')
    await click('#menu button:has-text("Export")')
    await page.waitForSelector('#toast:has-text("exported")')
    const saved = JSON.parse(await readFile(file, 'utf8'))
    assert.equal(saved.songs[0].pages.length, 2)
    assert.equal(saved.songs[0].useText, true)
    await page.setInputFiles('#project', file)
    await click('#confirm')
    assert.match(await page.textContent('#lyrics'), /Rolling like a wave/)
    await click('#pdfView')
    await click('#menu button:has-text("PDF pages")')
    await page.waitForSelector('#lyrics img:nth-child(2)')
    await click('#showTab')
    await page.setInputFiles('#scripts', score)
    await page.waitForSelector('#lyrics div')
    assert.match(await page.inputValue('#showText'), /Rolling like a wave/)
    await click('#pdfView')
    await click('#menu button:has-text("PDF pages")')
    await page.waitForSelector('#lyrics img:nth-child(2)')
    await seek.fill(String(end / 2))
    await page.fill('#showText', 'Verse\nChorus\nBridge\nEnd')
    await click('#applyShow')
    assert.equal(Number(await seek.inputValue()), 2)
    assert.equal(await page.locator('#lyrics div').count(), 4)
    await click('#pdfView')
    await click('#menu button:has-text("PDF pages")')
    assert.equal(Number(await seek.inputValue()), end / 2)
    const fullHeight = await page.locator('#lyrics').evaluate((el) => el.offsetHeight)
    if (process.env.PROMPI_CHECK_OUTPUT) {
      await click('#output')
      const opened = app.waitForEvent('window')
      await page.locator('#displayList button:enabled').first().click()
      output = await opened
      await output.waitForSelector('#lyrics img:nth-child(2)')
    }
    await seek.fill(String(end / 4))
    await click('#addChapter')
    await page.fill('#chapterName', 'Second song')
    await click('#confirm')
    await seek.fill(String(end / 4 + 1.5))
    await page.locator('#chapters .track').last().click({ button: 'right' })
    await click('#menu button:has-text("Move up")')
    assert.equal(Number(await seek.inputValue()), 1.5)
    assert.equal(await page.textContent('#chapters .active .trackname'), 'Second song')
    assert.equal(await page.locator('#lyrics section').count(), 2)
    const height = await page.locator('#lyrics').evaluate((el) => el.offsetHeight)
    assert.ok(Math.abs(height - fullHeight) < 2)
    if (output) {
      await output.waitForSelector('#lyrics section')
      assert.equal(await output.locator('#lyrics section').count(), 2)
      await click('#output')
      await click('#stopOutput')
    }
    await page.reload()
    await page.waitForSelector('#lyrics section')
    assert.equal(await page.textContent('#chapters .active .trackname'), 'Second song')
    await seek.fill('2.5')
    await click('#sections')
    await click('#markSection')
    await page.fill('#sectionName', 'Bridge')
    await click('#confirm')
    await page.waitForSelector('#sectionList .active')
    assert.equal(await page.textContent('#sectionList .active .trackname'), 'Bridge')
    await click('#sectionList .active [title="Move up"]')
    assert.equal(Number(await seek.inputValue()), 0)
    assert.equal(await page.textContent('#sectionList .track:first-child .trackname'), 'Bridge')
    await page.reload()
    await page.waitForSelector('#lyrics section')
    await click('#sections')
    assert.equal(await page.textContent('#sectionList .active .trackname'), 'Bridge')
    await page.keyboard.press('Escape')
    await click('#chapters .active .pick')
    assert.ok(await page.isHidden('#jumpView'))
    await page.locator('#jumpRows .jumpSection').last().click()
    assert.ok(Number(await seek.inputValue()) > 0)
    const last = page.locator('#jumpRows .jumpPart').last()
    await last.hover()
    await last.locator('[title="Move up"]').click()
    assert.equal(Number(await seek.inputValue()), 0)
    assert.ok(await page.isVisible('#songJump'))
    assert.deepEqual(errors, [])
  },
)

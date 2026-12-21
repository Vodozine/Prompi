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
    await click('#chapters .active .pick')
    assert.equal(await position(), 7.25)
    assert.equal(await page.locator('#jumpRows .jumpSection').count(), 5)
    await click('#jumpView')
    await page.locator('#jumpRows .jumpLyric').first().click()
    assert.equal(await position(), 1)
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Play')
    await page.keyboard.press('Escape')
    await click('#toggle')
    await click('#current')
    await page.locator('#jumpRows .jumpSection').last().click()
    assert.ok((await position()) >= 24 && (await position()) < 26)
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await page.keyboard.press('Escape')
    await click('#toggle')
    await page.fill('#seek', '7.25')
    await click('#toggle')
    await click('#expandScript')
    const editor = page.locator('#showText')
    const fullWindow = await page.evaluate(() => {
      const rect = document.querySelector('#scriptDialog').getBoundingClientRect()
      return rect.width === innerWidth && rect.height === innerHeight
    })
    assert.ok(fullWindow)
    const width = async () => (await editor.boundingBox()).width
    const initialWidth = await width()
    const grip = await page.locator('#outlineSizer').boundingBox()
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 30)
    await page.mouse.down()
    await page.mouse.move(grip.x + 60, grip.y + 30, { steps: 4 })
    await page.mouse.up()
    const resized = await width()
    assert.ok(resized < initialWidth)
    await click('#outlineToggle')
    assert.ok((await width()) > initialWidth)
    await click('#outlineToggle')
    assert.equal(await width(), resized)
    const readerSize = () => page.locator('#lyrics').evaluate((el) => getComputedStyle(el).fontSize)
    const originalSize = await readerSize()
    await click('#growScript')
    assert.equal(await editor.evaluate((el) => getComputedStyle(el).fontSize), '18px')
    assert.equal(await readerSize(), originalSize)
    await editor.fill('A song\nA line\nNext line\nSecond song\nFinal line')
    const lineClick = async (line, button = 'left') => {
      const y = await editor.evaluate((el, i) => {
        const css = getComputedStyle(el)
        return parseFloat(css.paddingTop) + (i + 0.5) * parseFloat(css.lineHeight)
      }, line)
      await editor.click({ button, position: { x: 42, y } })
    }
    await lineClick(0)
    await click('#markerTools [data-mark="Song"]')
    await lineClick(1)
    await click('#markerTools [data-mark="Verse"]')
    await lineClick(3, 'right')
    await click('#markerMenu [data-mark="Chorus"]')
    const draft = '# A song\n[Verse 1]\nA line\n[Chorus]\nNext line\nSecond song\nFinal line'
    assert.equal(await editor.inputValue(), draft)
    await page.fill('#scriptSearch', 'Second song')
    await click('#searchNext')
    await click('#markerTools [data-mark="Song"]')
    assert.equal(await page.locator('#scriptOutline .outlineSong').count(), 2)
    await page.locator('#scriptOutline .outlineSong').first().click()
    assert.equal(await page.evaluate(() => String(window.getSelection())), '# A song')
    await click('#closeScript')
    await editor.focus()
    await page.keyboard.press('ControlOrMeta+z')
    assert.equal(await editor.inputValue(), draft)
    for (const view of views) assert.doesNotMatch(await view.textContent('#lyrics'), /A song/)
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await click('#revertShow')
    assert.equal(await editor.inputValue(), initial)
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
    // Mark an already playing song privately, then cue and reorder it from the folded sidebar.
    await editor.fill('# Night\nFirst line\nSecond line\nThird line\nFourth line')
    await click('#applyShow')
    await page.fill('#seek', '1.25')
    await click('#expandScript')
    await editor.fill(
      '# Night\n[Verse 1]\nFirst line\n[Verse 2]\nSecond line\n[Bridge]\nThird line\n[Chorus]\nFourth line',
    )
    await click('#closeScript')
    const names = ['Verse 1', 'Verse 2', 'Bridge', 'Chorus']
    await page.waitForSelector('#draftSections button:last-child')
    assert.deepEqual(
      await page.locator('#draftSections button:not(.draftSong)').allTextContents(),
      names,
    )
    await click('#scriptToggle')
    assert.ok(await editor.isHidden())
    assert.ok(await page.isHidden('#markerTools'))
    assert.ok(await page.isVisible('#applyShow'))
    await click('#chapters .active .pick')
    await click('#jumpDraft button:has-text("Bridge")')
    assert.equal(await page.evaluate(() => String(window.getSelection())), '[Bridge]')
    assert.equal(await position(), 1.25)
    for (const view of views) assert.doesNotMatch(await view.textContent('#lyrics'), /Bridge/)
    await click('#scriptToggle')
    await click('#applyShow')
    const inline = page.locator('#liveParts .jumpPart')
    assert.deepEqual(await page.locator('#liveParts .jumpSection span').allTextContents(), names)
    assert.ok(await page.isHidden('#draftSections'))
    await inline.nth(2).locator('.jumpSection').click()
    assert.equal(await position(), 5)
    await inline.last().dragTo(inline.first(), { targetPosition: { x: 45, y: 4 } })
    assert.equal(await position(), 7)
    await click('#expandScript')
    assert.ok(await editor.isVisible())
    await click('#closeScript')
    assert.ok(await editor.isHidden())
    await click('#scriptToggle')
    const repeated =
      '# One\n[Verse]\nA\n[Chorus]\nSame\n[Bridge]\nB\n[Chorus]\nSame\n# Two\n[Outro]\nEnd'
    await editor.fill(repeated)
    await click('#applyShow')
    await page.fill('#seek', '8.25')
    await click('#edit')
    const draftParts = page.locator('#scriptOutline .outlinePart')
    const draftSongs = page.locator('#scriptOutline .outlineSong')
    const drag = (list, from, to) =>
      list.nth(from).dragTo(list.nth(to), { targetPosition: { x: 45, y: 4 } })
    await drag(draftParts, 3, 0)
    await drag(draftSongs, 1, 0)
    assert.match(await editor.inputValue(), /^# Two\n\[Outro\]\nEnd\n# One\n\[Chorus\]\nSame/)
    assert.equal(await position(), 8.25)
    for (const view of views) await view.waitForSelector('#lyrics div:first-child:has-text("One")')
    await click('#applyShow')
    assert.equal(await position(), 5.25)
    await click('#closeScript')
    await click('#toggle')
    await click('#chapters .active .pick')
    const jump = page.locator('#jumpRows .jumpPart')
    await drag(jump, 2, 0)
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    assert.ok((await position()) >= 7.25 && (await position()) < 9)
    assert.ok(await page.isVisible('#songJump'))
    await jump.last().locator('[title="Play next"]').click()
    assert.match(await editor.inputValue(), /\[Chorus\]\nSame\n\[Bridge\]\nB\n\[Verse\]\nA/)
    for (const view of views)
      await view.waitForFunction(
        () => document.querySelector('#lyrics div:nth-child(9)')?.textContent === 'Bridge',
      )
    await page.keyboard.press('Escape')
    await click('#toggle')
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
    await page.fill('#seek', '3')
    for (const view of views) {
      const incoming = view.locator('#lyrics .songTitle').nth(1)
      await incoming.waitFor()
      assert.equal(await incoming.textContent(), 'Second')
      assert.ok(
        await incoming.evaluate((title) => {
          const guide = document.querySelector('#guide').getBoundingClientRect()
          const reader = document.querySelector('#reader').getBoundingClientRect()
          const r = title.getBoundingClientRect()
          return r.top > guide.top && r.bottom < reader.bottom
        }),
      )
    }
    await page.fill('#seek', '3.94')
    await click('#toggle')
    await page.waitForFunction(() => document.querySelector('#current').textContent === 'Second')
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await click('#toggle')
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
    await click('#scriptToggle')
    await page.reload()
    await page.waitForSelector('#chapters .track')
    assert.ok(await editor.isHidden())
    await click('#scriptToggle')
    assert.deepEqual(await titles(), ['Third', 'Extra', 'Second', 'First'])
    await click('#expandScript')
    assert.equal(await width(), resized)
    assert.equal(await editor.evaluate((el) => getComputedStyle(el).fontSize), '18px')
    await click('#closeScript')
    if (output) {
      await click('#output')
      const opened = app.waitForEvent('window')
      await page.locator('#displayList button:enabled').first().click()
      output = await opened
      views[1] = output
    }
    await click('#setTab')
    await checkContinuousSet(page, views)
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
    await click('#continuous')
    await click('#timeline .track:nth-child(8) .pick')
    assert.equal(await page.getAttribute('#seek', 'max'), '13')
    await page.fill('#seek', '12.95')
    await click('#toggle')
    await page.waitForSelector('#timeline .track:nth-child(9).active')
    assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
    await page.fill('#seek', '11.95')
    await page.waitForSelector('#toggle[title="Play"]')
    assert.equal(await position(), 12)
    await click('#continuous')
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
    await click('#expandScript')
    await editor.fill('First\nOne line\nLast line')
    await lineClick(0)
    await click('#markerTools [data-mark="Song"]')
    await lineClick(2)
    await click('#markerTools [data-mark="Bridge"]')
    await click('#applyShow')
    await click('#closeScript')
    await click('#chapters .active .pick')
    await click('#jumpRows button:has-text("Bridge")')
    assert.equal(await position(), 2)
    await page.keyboard.press('Escape')
    await click('#setTab')
    assert.equal(await page.locator('.track').count(), 9)
    await page.locator('#timeline .track .pick').first().click()
    await page.fill('#seek', '13.25')
    await click('#timeline .active .pick')
    assert.equal(await position(), 13.25)
    assert.match(await page.textContent('#jumpRows [aria-current]'), /Chorus/)
    await page.locator('#jumpRows .jumpSection').last().click()
    assert.equal(await position(), 24)
    await jump.last().hover()
    await jump.last().locator('[title="Move up"]').click()
    assert.equal(await position(), 18)
    await jump.nth(3).hover()
    await jump.nth(3).locator('[title="Move down"]').click()
    assert.equal(await position(), 24)
    await page.keyboard.press('Escape')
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

async function checkContinuousSet(page, views) {
  const click = (s) => page.locator(s).click()
  const tracks = page.locator('#timeline .track')
  const length = Number(await page.getAttribute('#seek', 'max'))
  assert.equal(await page.isChecked('#continuous'), false)
  await page.fill('#seek', String(length - 1))
  await click('#continuous')
  assert.equal(Number(await page.getAttribute('#seek', 'max')), length + 1)
  const title = page.locator('#lyrics .songTitle').first()
  assert.equal(await title.textContent(), 'Paper Planes')
  const playNext = async (i) => {
    await tracks.nth(i).click({ button: 'right' })
    await click('#menu button:has-text("Play next")')
  }
  await playNext(2)
  assert.equal(await title.textContent(), 'Slow Motion')
  assert.equal(Number(await page.inputValue('#seek')), length - 1)
  await playNext(2)
  await page.fill('#seek', String(length + 0.92))
  for (const view of views) {
    await view.waitForFunction(
      () => document.querySelector('#lyrics .songTitle')?.textContent === 'Paper Planes',
    )
    await view.evaluate(() => {
      window.incoming = document.querySelector('#lyrics .songTitle')
      window.before = window.incoming.getBoundingClientRect().top
    })
  }
  await click('#toggle')
  await page.waitForSelector('#timeline .track:nth-child(2).active')
  assert.equal(await page.textContent('#current'), 'Paper Planes')
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Pause')
  assert.match(await page.textContent('#speed'), /^16 /)
  assert.ok(Number(await page.inputValue('#seek')) < 1)
  await click('#toggle')
  for (const view of views) {
    await view.waitForFunction(() => window.incoming.getBoundingClientRect().top < window.before)
    assert.ok(
      await view.evaluate(() => window.incoming === document.querySelector('#lyrics .songTitle')),
    )
  }
  await click('#continuous')
  assert.equal(await title.count(), 0)
  const end = Number(await page.getAttribute('#seek', 'max'))
  await page.fill('#seek', String(end - 0.05))
  await click('#toggle')
  await page.waitForSelector('#toggle[title="Play"]')
  assert.equal(await page.textContent('#current'), 'Paper Planes')
  assert.equal(Number(await page.inputValue('#seek')), end)
  await tracks.first().locator('.pick').click()
}

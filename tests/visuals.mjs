import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtemp, rm, writeFile, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, extname } from 'node:path'

// Local test signals. No device permissions or network services required.
async function fixture(page, dir) {
  const video = join(
    dir,
    'Split' + (process.env.PROMPI_TEST_CLIP ? extname(process.env.PROMPI_TEST_CLIP) : '.webm'),
  )
  const audio = join(dir, 'Music.wav')
  const still = join(dir, 'Still.png')
  const data = await page.evaluate(async (record) => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 90
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#247fc2'
    ctx.fillRect(0, 0, 320, 90)
    const image = canvas.toDataURL().split(',')[1]
    if (!record) return { image }
    const sound = new AudioContext()
    const dest = sound.createMediaStreamDestination()
    const osc = sound.createOscillator()
    const gain = sound.createGain()
    gain.gain.value = 0.15
    osc.connect(gain).connect(dest)
    osc.start()
    const stream = canvas.captureStream(20)
    stream.addTrack(dest.stream.getAudioTracks()[0])
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8,opus' })
    const done = new Promise((resolve) => (rec.ondataavailable = (e) => resolve(e.data)))
    rec.start()
    for (let i = 0; i < 48; i++) {
      ctx.fillStyle = i % 2 ? '#d82211' : '#c93323'
      ctx.fillRect(0, 0, 160, 90)
      ctx.fillStyle = '#00d769'
      ctx.fillRect(160, 0, 160, 90)
      await new Promise((r) => setTimeout(r, 50))
    }
    rec.stop()
    const bytes = [...new Uint8Array(await (await done).arrayBuffer())]
    stream.getTracks().forEach((t) => t.stop())
    await sound.close()
    return { bytes, image }
  }, !process.env.PROMPI_TEST_CLIP)
  if (process.env.PROMPI_TEST_CLIP) await copyFile(process.env.PROMPI_TEST_CLIP, video)
  else await writeFile(video, Buffer.from(data.bytes))
  await writeFile(still, Buffer.from(data.image, 'base64'))
  const count = 16000 * 22,
    wav = Buffer.alloc(44 + count * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(16000, 24)
  wav.writeUInt32LE(32000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(count * 2, 40)
  for (let i = 0; i < count; i++)
    wav.writeInt16LE(Math.round(4500 * Math.sin(i * 0.12)), 44 + i * 2)
  await writeFile(audio, wav)
  return [video, audio, still]
}

async function launchDesk(t) {
  const dir = await mkdtemp(join(tmpdir(), 'prompi-visuals-'))
  const executablePath = process.env.PROMPI_BINARY
  const args = ['--user-data-dir=' + dir, '--mute-audio']
  if (!executablePath) args.unshift('.')
  const app = await electron.launch({ executablePath, args })
  t.after(async () => {
    await app.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) console.log(m.text())
  })
  page.setDefaultTimeout(6000)
  const click = (id) => page.locator('#vs' + id).click()
  await page.waitForSelector('#visuals', { state: 'attached' })
  assert.ok((await page.isHidden('#dashboard')) && (await page.isHidden('#vsToggle')))
  await page.click('#settings')
  await page.check('#enableVisuals')
  if (process.env.PROMPI_VIEW_SHOT)
    await page.locator('#visualSettings').screenshot({ path: process.env.PROMPI_VIEW_SHOT })
  await page.click('#settingsClose')
  return { app, page, dir, errors, click }
}

test('Local audio output, test tone, mute, device changes and restoration', async (t) => {
  const { page, click, errors } = await launchDesk(t)
  // Observe the actual Web Audio context. Device availability differs on headless CI.
  const observe = () => {
    window.AudioContext = class extends AudioContext {
      constructor(...args) {
        super(...args)
        window.testContext = this
      }
    }
  }
  await page.evaluate(observe)
  await click('Toggle')
  const output = page.locator('#vsAudioOutput')
  const tone = page.locator('#vsTestAudio')
  await page.waitForSelector('#vsTestAudio:enabled')
  assert.equal(await output.inputValue(), '')
  await click('TestAudio')
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#vsMeter-master').style.height) < 95,
  )
  await page.waitForSelector('#vsTestAudio:enabled')
  await click('MuteAll')
  assert.ok(await tone.isDisabled())
  await click('MuteAll')
  await click('Dashboard')
  const id = await output.evaluate(
    (el) => Array.from(el.options).find((o) => o.value && o.value !== 'communications')?.value,
  )
  if (id) {
    await output.selectOption(id)
    await page.waitForSelector('#vsAudioOutput:enabled')
    assert.ok(await page.evaluate((id) => window.testContext.sinkId === id, id))
    await click('Close')
    await page.reload()
    await page.evaluate(observe)
    await click('Toggle')
    await page.waitForSelector('#vsAudioOutput:enabled')
    assert.ok(await page.evaluate((id) => window.testContext.sinkId === id, id))
    await page.evaluate((id) => {
      const devices = navigator.mediaDevices
      const enumerate = devices.enumerateDevices.bind(devices)
      devices.enumerateDevices = async () => (await enumerate()).filter((d) => d.deviceId !== id)
      devices.dispatchEvent(new Event('devicechange'))
    }, id)
    await page.waitForSelector('#vsAudioOutput.vs-warn')
    assert.ok(await tone.isDisabled())
    await output.selectOption('')
    await page.waitForSelector('#vsTestAudio:enabled')
    assert.equal(await page.evaluate(() => window.testContext.sinkId), '')
  }
  assert.deepEqual(errors, [])
})

test('Console faders drag, mute, show gain and retain their levels across views', async (t) => {
  const { page, click, errors } = await launchDesk(t)
  await click('Toggle')
  const music = page.locator('#vsLevel-music')
  const readout = page.locator('#vsValue-music')
  await page.waitForSelector('#vsValue-music:has-text("−2.5")')
  const box = await music.boundingBox()
  const x = box.x + box.width / 2
  await page.mouse.move(x, box.y + box.height * 0.27)
  await page.mouse.down()
  await page.mouse.move(x, box.y + box.height * 0.8)
  await page.mouse.up()
  assert.ok(Number(await music.inputValue()) < 25)
  await music.press('End')
  assert.equal(await readout.textContent(), '0.0')
  await music.press('Home')
  assert.equal(await readout.textContent(), '−∞')
  await music.fill('50')
  assert.equal(await readout.textContent(), '−6.0')
  assert.equal(await music.getAttribute('aria-valuetext'), '50% · −6.0 dB')
  await click('Mute-music')
  await click('Dashboard')
  assert.equal(await page.getAttribute('#vsMute-music', 'aria-pressed'), 'true')
  assert.equal(await page.inputValue('#vsLevel-video'), '75')
  assert.equal(await page.inputValue('#vsLevel-master'), '85')
  await click('Mute-music')
  await click('Close')
  await page.reload()
  await page.click('#dashboard')
  await page.waitForSelector('#vsValue-music:has-text("−6.0")')
  assert.equal(await music.inputValue(), '50')
  assert.deepEqual(errors, [])
})

test('Dashboard keeps one live reader, playback position and Full Show controls', async (t) => {
  const { page, app, click, errors } = await launchDesk(t)
  await page.waitForSelector('#lyrics .cue')
  await page.fill('#seek', '3.5')
  await page.click('#mirror')
  await page.click('#dashboard')
  await page.waitForSelector('#vsReader #lyrics .cue')
  assert.equal(await page.inputValue('#seek'), '3.5')
  assert.equal(await page.locator('#feed').evaluate((el) => el.style.transform), '')
  await page.keyboard.press('Space')
  await page.waitForFunction(() => +document.getElementById('seek').value > 3.55)
  await click('Visuals')
  await page.waitForSelector('main #reader')
  assert.equal(await page.locator('#feed').evaluate((el) => el.style.transform), 'scaleX(-1)')
  await click('Dashboard')
  await page.waitForSelector('#vsRunning.playing')
  await click('Prompt')
  assert.ok(Number(await page.inputValue('#seek')) > 3.55)
  await click('Faster')
  assert.match(await page.innerText('#vsSpeed'), /19 lines/)
  await page.keyboard.press('PageDown')
  await page.waitForSelector('#vsNow:has-text("Paper Planes")')
  await page.keyboard.press('Escape')
  await page.waitForSelector('footer #seek')
  assert.equal(await page.locator('#reader').count(), 1)
  await page.locator('.track.active').click({ button: 'right' })
  await page.click('#menu button:has-text("Open in Full Show")')
  await page.fill('#showText', '# First\nOpening line\n# Second\nFinal line')
  await page.click('#applyShow')
  await page.click('#dashboard')
  await click('Next')
  await page.waitForSelector('#vsNow:has-text("Second")')
  assert.match(await page.textContent('#vsReader #lyrics'), /Final line/)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 610))
  await page.waitForFunction(() => innerWidth <= 900)
  for (const id of ['reader', 'vsPreview', 'vsLive', 'vsMap', 'vsFaders', 'vsClips', 'vsPrompt']) {
    const box = await page.locator('#' + id).boundingBox()
    assert.ok(box?.width && box.height, id)
  }
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('.vs-work > section')].every(
        (el) => el.scrollHeight <= el.clientHeight + 1,
      ),
    ),
  )
  await click('Close')
  await page.waitForSelector('main #reader')
  assert.equal(await page.textContent('#current'), 'Second')
  assert.deepEqual(errors, [])
})

test('Video picker shows occupied monitors and stops only its selected output', async (t) => {
  const { app, page, errors, click } = await launchDesk(t)
  // Simulate a second monitor in a small corner of the test app. No OS display changes.
  const displayId = await app.evaluate(({ screen, BrowserWindow }) => {
    const operator = screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds())
    const id = operator.id + 1
    const { x, y } = operator.bounds
    screen.getAllDisplays = () => [
      operator,
      { id, label: 'Stage TV', bounds: { x, y, width: 320, height: 180 } },
    ]
    return id
  })
  await click('Toggle')
  const opened = app.waitForEvent('window')
  await page.evaluate((id) => window.prompi.output(id), displayId)
  const performer = await opened
  await click('Dashboard')
  await page.waitForSelector('#vsPerformer[data-state="Live"]')
  await click('BlankLyrics')
  await performer.waitForSelector('#reader', { state: 'hidden' })
  assert.ok(await page.isVisible('#vsReader #reader'))
  assert.equal(await page.getAttribute('#vsBlackAll', 'aria-pressed'), 'false')
  await click('BlankLyrics')
  await performer.waitForSelector('#reader')
  await click('BlackAll')
  assert.ok(await performer.isVisible('#reader'))
  assert.equal(await page.getAttribute('#vsPerformer', 'data-state'), 'Live')
  await click('BlackAll')
  await click('Visuals')
  await click('Layout')
  await click('Output')
  const panel = page.locator('#vsOutputPanel')
  const rows = panel.locator('#vsDisplayList button')
  await panel.waitFor()
  assert.equal(await rows.count(), 2)
  assert.match(await rows.first().innerText(), /Operator/)
  assert.ok(await rows.first().isDisabled())
  assert.match(await rows.last().innerText(), /Stage TV\s+320 × 180 · Performer/)
  assert.ok(await rows.last().isDisabled())
  assert.match(await panel.innerText(), /stop performer output/i)
  assert.ok(await page.isHidden('#vsStopOutput'))
  const box = await panel.boundingBox()
  const anchor = await page.locator('#vsOutput').boundingBox()
  assert.ok(box.y >= 0 && box.y + box.height <= anchor.y && box.height > 140)
  await page.evaluate(() => window.prompi.output(null))
  await panel.locator('#vsDisplayList button:enabled').waitFor()
  await rows.last().click()
  await page.waitForSelector('#vsOutput.connected')
  assert.match(await page.textContent('#vsOutputName'), /Stage TV/)
  await click('NewScreen')
  await click('Output')
  assert.match(await rows.last().innerText(), /Video · Rear wall/)
  assert.ok(await rows.last().isDisabled())
  assert.ok(await page.isHidden('#vsStopOutput'))
  await page.keyboard.press('Escape')
  await page.locator('.vs-screen').first().click()
  await click('Output')
  assert.equal(await rows.last().getAttribute('aria-pressed'), 'true')
  await click('StopOutput')
  await page.waitForSelector('#vsRouteCount:has-text("Preview only")')
  await click('Output')
  await app.evaluate(({ screen }) => {
    const [operator, other] = screen.getAllDisplays()
    screen.getAllDisplays = () => [operator]
    screen.emit('display-removed', {}, other)
  })
  await panel.getByText(/extend your desktop/).waitFor()
  assert.equal(await rows.count(), 1)
  assert.equal(await page.locator('.vs-screen').count(), 2)
  assert.deepEqual(errors, [])
})

test('Selecting or reselecting music keeps playback until Switch succeeds', async (t) => {
  const { app, page, dir, click, errors } = await launchDesk(t)
  const [, first] = await fixture(page, dir)
  const second = join(dir, 'Encore.wav')
  await copyFile(first, second)
  await mediaDialogs(app, [first, second])
  await click('Toggle')
  await click('Add')
  const tracks = page.locator('#vsClips .pick')
  await tracks.first().click()
  await click('MusicPlay')
  await page.waitForFunction(() => +document.querySelector('#vsMusicSeek').value > 0.4)
  const pos = Number(await page.inputValue('#vsMusicSeek'))
  await tracks.first().click()
  assert.ok(await page.isHidden('#vsSwitchMusic'))
  await tracks.last().click()
  await page.waitForSelector('#vsSwitchMusic:has-text("Encore")')
  await page.waitForFunction((pos) => +document.querySelector('#vsMusicSeek').value > pos, pos)
  assert.equal(await page.textContent('#vsMusic option:checked'), 'Music.wav')
  await click('CancelMusic')
  // A failed start must leave the live track connected and advancing.
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      HTMLMediaElement.prototype.play = play
      return Promise.reject(new Error('Test playback failure'))
    }
  })
  await page.selectOption('#vsMusic', { label: 'Encore.wav' })
  await click('SwitchMusic')
  await page.waitForSelector('#vsStatus:has-text("current track is unchanged")')
  const before = Number(await page.inputValue('#vsMusicSeek'))
  await page.waitForFunction((pos) => +document.querySelector('#vsMusicSeek').value > pos, before)
  assert.equal(await page.textContent('#vsMusic option:checked'), 'Music.wav')
  await click('Dashboard')
  await click('SwitchMusic')
  await page.waitForSelector('#vsSwitchMusic', { state: 'hidden' })
  assert.equal(await page.textContent('#vsMusic option:checked'), 'Encore.wav')
  await page.waitForFunction(() => +document.querySelector('#vsMusicSeek').value > 0.2)
  assert.equal(await page.getAttribute('#vsMusicPlay', 'data-icon'), 'pause')
  assert.deepEqual(errors, [])
})

test('An audience decode failure blocks Cut and Go Live without replacing the live picture', async (t) => {
  const { app, page, dir, click, errors } = await launchDesk(t)
  const [video, , image] = await fixture(page, dir)
  await mediaDialogs(app, [image, video])
  await app.evaluate(({ screen, BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows()[0]
    const operator = screen.getDisplayMatching(main.getBounds())
    const { x, y } = main.getBounds()
    screen.getAllDisplays = () => [
      operator,
      { id: operator.id + 1, label: 'Stage TV', bounds: { x, y, width: 200, height: 115 } },
    ]
  })
  await click('Toggle')
  await click('Layout')
  await click('Output')
  const opened = app.waitForEvent('window')
  await page.locator('#vsDisplayList button:enabled').click()
  const output = await opened
  await page.waitForSelector('#vsOutput.connected')
  await click('Layout')
  await click('Add')
  await click('CueNext')
  await click('Cut')
  const blue = () =>
    document.querySelector('canvas').getContext('2d').getImageData(100, 57, 1, 1).data[2] > 120
  await output.waitForFunction(blue, null, { timeout: 6000 })
  await app.evaluate(({ BrowserWindow, session }) => {
    const target = BrowserWindow.getAllWindows().find((w) =>
      w.webContents.getURL().includes('audience.html'),
    )
    session.defaultSession.webRequest.onBeforeRequest((d, cb) =>
      cb({ cancel: d.webContentsId === target.webContents.id && d.url.includes('Split.') }),
    )
  })
  await click('CueNext')
  await page.waitForSelector('#vsHealth:has-text("Playback failed")')
  assert.match(await page.innerText('#vsHealth'), /Rear wall.*Split/)
  for (const id of ['Take', 'TakeAll', 'Cut']) assert.ok(await page.isDisabled('#vs' + id))
  assert.ok(await output.evaluate(blue))
  await app.evaluate(({ session }) => session.defaultSession.webRequest.onBeforeRequest(null))
  // Re-cue the same file after recovery without having to pick a different clip.
  await page.locator('#vsClips .pick').last().click()
  await click('Take')
  await page.waitForSelector('#vsLiveName:has-text("Split")')
  assert.deepEqual(errors, [])
})

async function mediaDialogs(app, inputs, show) {
  await app.evaluate(
    ({ dialog }, { inputs, show }) => {
      dialog.showOpenDialog = async (_, opts) => ({
        filePaths: opts.title === 'Open a production' ? [show] : inputs,
      })
      dialog.showSaveDialog = async () => ({ filePath: show })
      dialog.showMessageBox = async () => ({ response: 1 })
    },
    { inputs, show },
  )
}

test('Live video starts the linked lyrics only on playback, even after a portable round trip', async (t) => {
  const { app, page, dir, errors, click } = await launchDesk(t)
  const [video] = await fixture(page, dir)
  await mediaDialogs(app, [video], join(dir, 'Lyrics.prompishow'))
  await page.fill('#seek', '3.5')
  await click('Toggle')
  await click('Add')
  await click('CueNext')
  await page.waitForSelector('#vsTake:enabled')
  assert.equal(await page.inputValue('#vsLyrics'), '')
  await page.selectOption('#vsLyrics', { label: '2 · Paper Planes' })
  await click('Audition')
  await page.waitForFunction(() => +document.querySelector('#vsCueSeek').value > 0)
  assert.equal(await page.inputValue('#seek'), '3.5')
  assert.equal(await page.textContent('#current'), 'Northern Lights')
  await click('Audition')
  await click('Close')
  await page.locator('#timeline .pick').nth(1).press('Alt+ArrowDown')
  await click('Toggle')
  await click('Pack')
  await page.waitForSelector('#vsStatus:has-text("exported")')
  await click('Open')
  await page.waitForSelector('#vsStatus:has-text("linked locally")')
  await click('CueNext')
  assert.equal(await page.textContent('#vsLyrics option:checked'), '3 · Paper Planes')
  if (process.env.PROMPI_SONG_LINK_SHOT)
    await page.locator('.vs-library').screenshot({ path: process.env.PROMPI_SONG_LINK_SHOT })
  await click('Dashboard')
  await click('Take')
  await page.waitForSelector('#vsRunning.playing')
  assert.equal(await page.textContent('#vsNow'), 'Paper Planes')
  await page.waitForFunction(() => +document.querySelector('#seek').value > 0)
  await click('Prompt')
  await page.fill('#seek', '5')
  await click('Restart')
  await page.waitForSelector('#vsRunning.playing')
  assert.ok(Number(await page.inputValue('#seek')) < 1)
  await click('Prompt')
  await click('Stop')
  await click('Close')
  await page.click('#settings')
  await page.uncheck('#enableVisuals')
  await page.click('#settingsClose')
  await page.reload()
  await page.waitForSelector('#visuals', { state: 'attached' })
  assert.ok((await page.isHidden('#dashboard')) && (await page.isHidden('#vsToggle')))
  assert.equal(await page.textContent('#current'), 'Paper Planes')
  assert.deepEqual(errors, [])
})

test('A video held in blackout waits to start its Full Show chapter', async (t) => {
  const { app, page, dir, errors, click } = await launchDesk(t)
  const [video] = await fixture(page, dir)
  await mediaDialogs(app, [video], join(dir, 'Chapters.prompishow'))
  await page.click('#showTab')
  await page.fill('#showText', '# Opener\nIntro line\n# Finale\nFirst line\nSecond line\nLast line')
  await page.click('#applyShow')
  await page.click('#setTab')
  await click('Toggle')
  await click('Add')
  await click('CueNext')
  await page.selectOption('#vsLyrics', { label: '2 · Finale' })
  await page.selectOption('#vsBlackMode', 'pause')
  await click('Black')
  await click('Cut')
  await click('Dashboard')
  await page.waitForSelector('#vsLiveName:has-text("Split")')
  assert.equal(await page.textContent('#vsNow'), 'Northern Lights')
  assert.equal(await page.textContent('#vsRunning'), 'Paused')
  await click('Black')
  await page.waitForSelector('#vsRunning.playing')
  assert.equal(await page.textContent('#vsNow'), 'Finale')
  assert.ok(Number(await page.inputValue('#seek')) >= 2)
  await click('Prompt')
  await click('Visuals')
  await page.selectOption('#vsLyrics', '')
  await click('Restart')
  await page.waitForFunction(() => +document.querySelector('#vsLiveSeek').value > 0.1)
  assert.equal(await page.getAttribute('#toggle', 'title'), 'Play')
  assert.deepEqual(errors, [])
})

test('Visual running order survives cueing, view changes, autosave and portable export', async (t) => {
  const { app, page, dir, errors, click } = await launchDesk(t)
  const [video, music] = await fixture(page, dir)
  const stills = []
  for (const [name, color] of [
    ['Blue wash', '#2678f9'],
    ['Encore', '#db3681'],
    ['Amber wash', '#fa9224'],
  ]) {
    const file = join(dir, name + '.png')
    const data = await page.evaluate((color) => {
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      const gradient = ctx.createRadialGradient(150, 155, 0, 150, 155, 185)
      gradient.addColorStop(0, color)
      gradient.addColorStop(1, '#0a0f1e')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return canvas.toDataURL().split(',')[1]
    }, color)
    await writeFile(file, Buffer.from(data, 'base64'))
    stills.push(file)
  }
  await mediaDialogs(app, [video, music, ...stills], join(dir, 'Set.prompishow'))
  const rows = page.locator('#vsClips .track')
  const order = () => page.locator('#vsClips .vs-clip-name').allTextContents()
  const split = 'Split' + extname(video)
  const [audio, blue, encore, amber] = [
    'Music.wav',
    'Blue wash.png',
    'Encore.png',
    'Amber wash.png',
  ]
  await click('Toggle')
  await click('Add')
  await click('List')
  await rows.nth(4).dragTo(rows.first(), { targetPosition: { x: 45, y: 4 } })
  assert.deepEqual(await order(), [amber, split, audio, blue, encore])
  await rows.first().locator('.pick').press('Alt+ArrowDown')
  assert.deepEqual(await order(), [split, amber, audio, blue, encore])
  await rows.nth(1).hover()
  await rows.nth(1).locator('.more').click()
  await page.locator('#vsMediaMenu button:has-text("Move down")').click()
  assert.deepEqual(await order(), [split, audio, amber, blue, encore])
  await click('CueNext')
  await click('Assign')
  await click('Cut')
  await rows.nth(1).locator('.pick').click()
  await click('MusicPlay')
  await click('CueNext')
  assert.equal(await page.textContent('#vsPreviewName'), amber)
  await page.waitForFunction(() => +document.querySelector('#vsMusicSeek').value > 0)
  const before = Number(await page.inputValue('#vsMusicSeek'))
  await page.fill('#vsSearch', 'wash')
  await page.locator('#vsClips .track:visible .pick').last().press('Alt+ArrowUp')
  await page.fill('#vsSearch', '')
  assert.deepEqual(await order(), [split, audio, blue, amber, encore])
  assert.equal(await page.textContent('#vsPreviewName'), amber)
  assert.equal(await page.textContent('#vsLiveName'), split)
  await page.waitForFunction(
    (before) => +document.querySelector('#vsMusicSeek').value > before,
    before,
  )
  await page.locator('#vsSearch').blur()
  await page.mouse.move(400, 100)
  if (process.env.PROMPI_LIST_SHOT)
    await page.locator('.vs-library').screenshot({ path: process.env.PROMPI_LIST_SHOT })
  await click('Grid')
  assert.deepEqual(await order(), [split, audio, blue, amber, encore])
  assert.equal(await page.locator('#vsClips .vs-thumb:visible').count(), 5)
  if (process.env.PROMPI_GRID_SHOT)
    await page.locator('.vs-library').screenshot({ path: process.env.PROMPI_GRID_SHOT })
  await click('Dashboard')
  await page.locator('#vsClips .pick').last().click({ button: 'right' })
  await page.locator('#vsMediaMenu button:has-text("Play next")').click()
  const saved = [split, encore, audio, blue, amber]
  assert.deepEqual(await order(), saved)
  assert.equal(await page.textContent('#vsPreviewName'), encore)
  assert.equal(await page.textContent('#vsLiveName'), split)
  await click('List')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 610))
  await page.waitForFunction(() => innerWidth <= 900)
  assert.ok(
    await page.evaluate(() =>
      [...document.querySelectorAll('.vs-work > section, #vsClips')].every(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    ),
  )
  await click('Visuals')
  await click('Pack')
  await page.waitForSelector('#vsStatus:has-text("exported")')
  await click('Close')
  await page.reload()
  await click('Toggle')
  await rows.nth(4).waitFor()
  assert.deepEqual(await order(), saved)
  await rows.first().locator('.pick').press('Alt+ArrowDown')
  assert.equal((await order())[0], encore)
  await click('Open')
  await page.waitForFunction(() =>
    document.querySelector('#vsClips .vs-clip-name')?.textContent.startsWith('Split'),
  )
  assert.deepEqual(await order(), saved)
  assert.equal(await page.textContent('#vsPreviewName'), split)
  assert.deepEqual(errors, [])
})

test(
  'Stage desk, per-group playback, audio, blackout and portable show',
  { timeout: 80000 },
  async (t) => {
    const { app, page, dir, errors, click } = await launchDesk(t)
    const media = (title) => page.locator('#vsClips .pick').filter({ hasText: title }).click()
    const wait = (fn) => page.waitForFunction(fn)
    const inputs = await fixture(page, dir)
    const show = join(dir, 'Portable.prompishow')
    await mediaDialogs(app, inputs, show)
    await click('Toggle')
    await click('Add')
    await media('Split')
    await page.waitForSelector('#vsTake:enabled')
    assert.equal((await page.innerText('#vsTake')).trim(), 'Go Live')
    await page.selectOption('#vsBlackMode', 'pause')
    await click('Assign')
    await click('Layout')
    await click('NewScreen')
    await page.selectOption('#vsMode', 'span')
    await page.fill('#vsX', '1600')
    await page.press('#vsX', 'Tab')
    await click('Layout')
    assert.equal(await page.textContent('#vsSource option:checked'), 'Main')
    await click('Cut')
    await wait(() => parseFloat(document.getElementById('vsMeter-master').style.height) < 99)
    await page.selectOption('#vsSource', '')
    await wait(() => parseFloat(document.getElementById('vsMeter-master').style.height) > 99)
    await click('EnableSound')
    await wait(() => parseFloat(document.getElementById('vsMeter-master').style.height) < 99)
    await media('Music')
    await click('MusicPlay')
    await click('Dashboard')
    await wait(() =>
      ['music', 'video'].every(
        (k) => parseFloat(document.getElementById('vsMeter-' + k).style.height) < 99,
      ),
    )
    await wait(() =>
      [...document.querySelectorAll('.vs-screen canvas')].every(
        (c, i) => c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[i] > 130,
      ),
    )
    await page.fill('#vsFade', '0.15')
    await page.press('#vsFade', 'Tab')
    await page.fill('#vsTransition', '0.1')
    await page.press('#vsTransition', 'Tab')
    await click('Black')
    await wait(() => document.getElementById('vsPlay').dataset.icon === 'play')
    assert.equal(await page.getAttribute('#vsMusicPlay', 'data-icon'), 'pause')
    await wait(() => parseFloat(document.getElementById('vsMeter-video').style.height) > 99)
    await click('Black')
    await wait(() => document.getElementById('vsPlay').dataset.icon === 'pause')
    await click('Black')
    await media('Split')
    await click('Cut')
    assert.equal(await page.getAttribute('#vsBlack', 'aria-pressed'), 'true')
    await wait(() => document.getElementById('vsPlay').dataset.icon === 'play')
    await click('Black')
    await wait(() => document.getElementById('vsPlay').dataset.icon === 'pause')
    await click('Next')
    await click('Prev')
    await page.waitForSelector('#vsPreviewName:has-text("Split")')
    await media('Still')
    await click('Prompt')
    await page.waitForSelector('#vsTake:enabled')
    await wait(() => Number(document.getElementById('seek').value) > 0.05)
    if (process.env.PROMPI_DASHBOARD_SHOT)
      await page.screenshot({ path: process.env.PROMPI_DASHBOARD_SHOT })
    if (process.env.PROMPI_FADER_SHOT)
      await page.locator('#vsFaders').screenshot({ path: process.env.PROMPI_FADER_SHOT })
    await click('Prompt')
    await click('Next')
    assert.equal(await page.textContent('#vsPreviewName'), 'Still.png')
    await click('Take')
    await wait(() => document.getElementById('vsLiveName').textContent === 'Still.png')
    await click('Visuals')
    assert.equal(await page.getAttribute('#vsMusicPlay', 'data-icon'), 'pause')
    assert.equal(await page.textContent('#vsLiveName'), 'Still.png')
    await click('Layout')
    if (process.env.PROMPI_CHECK_OUTPUT) {
      await click('Output')
      const displayId = await app.evaluate(({ screen, BrowserWindow }) => {
        const operator = screen.getDisplayMatching(BrowserWindow.getAllWindows()[0].getBounds())
        return screen.getAllDisplays().find((d) => d.id !== operator.id).id
      })
      const opened = app.waitForEvent('window')
      await page.locator('#vsDisplayList button:enabled').first().click()
      const external = await opened
      external.setDefaultTimeout(5000)
      await assert.rejects(
        page.evaluate((id) => window.prompi.output(id), displayId),
        /already has an output/,
      )
      // Exercise an independent performer window on a simulated third display.
      // Keep the real audience display running and leave OS settings alone.
      const promptId = await app.evaluate(({ screen }, displayId) => {
        const displays = screen.getAllDisplays()
        const { x, y } = displays.find((d) => d.id === displayId).bounds
        const id = 1 + Math.max(...displays.map((d) => d.id))
        screen.getAllDisplays = () => [
          ...displays,
          { id, bounds: { x, y, width: 480, height: 270 } },
        ]
        return id
      }, displayId)
      const performerWindow = app.waitForEvent('window')
      await page.evaluate((id) => window.prompi.output(id), promptId)
      const performer = await performerWindow
      await performer.waitForSelector('#lyrics .cue', { timeout: 5000 })
      await click('Prompt')
      await wait(() => Number(document.getElementById('seek').value) > 0.04)
      await external.waitForFunction(() => {
        const c = document.querySelector('canvas')
        return c && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[2] > 120
      })
      await click('BlackAll')
      await external.waitForFunction(() => {
        const c = document.querySelector('canvas')
        return c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[2] === 0
      })
      await click('BlackAll')
      assert.ok(await performer.isVisible('#reader'))
      await click('Prompt')
      const stopped = performer.waitForEvent('close', { timeout: 3000 })
      await page.evaluate(() => window.prompi.output(null))
      await stopped
      await click('Layout')
      await media('Split')
      await click('Cut')
      await external.waitForFunction(() => {
        const c = document.querySelector('canvas')
        const pixel = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data
        return pixel[1] > 110 && pixel[2] < 120
      })
      await media('Still')
      await click('Cut')
      await click('Layout')
      await click('Output')
      await click('StopOutput')
      await page.waitForSelector('#vsRouteCount:has-text("Preview only")')
    }
    await click('NewGroup')
    await click('Layout')
    await media('Split')
    await click('Cut')
    assert.equal(await page.locator('#vsGroups button').count(), 2)
    if (process.env.PROMPI_VISUALS_SHOT)
      await page.screenshot({ path: process.env.PROMPI_VISUALS_SHOT })
    await click('Pack')
    await page.waitForSelector('#vsStatus:has-text("exported")')
    await click('Close')
    await page.reload()
    await click('Toggle')
    await page.waitForSelector('#vsGroups button:nth-child(2)')
    assert.equal(await page.locator('#vsClips .pick').count(), 3)
    await click('Close')
    await page.reload()
    await page.waitForSelector('#vsToggle')
    for (const input of inputs) await rm(input)
    await click('Toggle')
    await page.waitForSelector('#vsStatus:has-text("missing")')
    await click('Open')
    await page.waitForSelector('#vsStatus:has-text("linked locally")')
    assert.equal(await page.locator('.vs-screen').count(), 2)
    assert.equal(await page.locator('#vsGroups button').count(), 2)
    await click('Prev')
    await page.waitForSelector('#vsPreviewName:has-text("Split")')
    await click('Take')
    await wait(() => parseFloat(document.getElementById('vsMeter-video').style.height) < 99)
    await wait(() =>
      [...document.querySelectorAll('.vs-screen canvas')].some(
        (c) => c.getContext('2d').getImageData(c.width / 4, c.height / 2, 1, 1).data[0] > 130,
      ),
    )
    await click('Stop')
    assert.equal(await page.textContent('#vsLiveName'), '')
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector('.vs-channel').getBoundingClientRect().bottom <=
          document.getElementById('vsFade').getBoundingClientRect().top,
      ),
    )
    assert.deepEqual(errors, [])
  },
)

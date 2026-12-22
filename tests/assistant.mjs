import { test } from 'node:test'
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test(
  'Combined settings, attached text, show review, lyrics and shutdown',
  { timeout: 60000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), 'prompi-assistant-'))
    const app = await electron.launch({ args: ['.', '--user-data-dir=' + dir] })
    t.after(async () => {
      await app.close()
      await rm(dir, { recursive: true, force: true, maxRetries: 3 })
    })
    const p = await app.firstWindow()
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(5500)
    const click = (s) => p.locator(s).click()
    const shot = async (name, selector) => {
      if (process.env.PROMPI_ASSISTANT_SHOTS) {
        await p.mouse.move(61, 105)
        await p.waitForTimeout(180)
        await p.locator(selector).screenshot({ path: '.vodo/shots/' + name + '.png' })
      }
    }
    await app.evaluate(() => {
      globalThis.requests = []
      globalThis.fetch = async (url, init) => {
        if (String(url) === 'https://api.grok.com/v1/models')
          return Response.json({ data: [{ id: 'grok-4.7' }] })
        if (String(url).startsWith('https://lrclib.net/api/search?'))
          return Response.json([
            { trackName: 'DEMO', artistName: 'Demo band', plainLyrics: 'Example line' },
          ])
        if (String(url) !== 'https://api.grok.com/v1/responses')
          throw Error('Unexpected destination')
        const body = JSON.parse(init.body)
        globalThis.requests.push(body)
        const answer =
          globalThis.requests.length === 1
            ? { action: 'read', target: 'project' }
            : {
                action: 'show',
                message: 'I added the title and a verse marker.',
                title: 'Evening set',
                text: '# Northern Lights\n[Verse 1]\nWe took the long way home\nThere was no one on the road',
              }
        return new Response(
          'data: ' +
            JSON.stringify({
              type: 'response.completed',
              response: {
                output: [{ content: [{ type: 'output_text', text: JSON.stringify(answer) }] }],
              },
            }) +
            '\n\n',
        )
      }
    })
    await p.waitForSelector('#assistantButton', { state: 'attached' })
    assert.ok(await p.isHidden('#assistantButton'))
    await click('#settings')
    await shot('settings-general', '#preferences')
    const tab = (name) => click('[data-page="' + name + 'Settings"]')
    await tab('reading')
    await click('#centered')
    assert.ok(await p.isVisible('#lyrics.centered'))
    await tab('display')
    await p.fill('#safeArea', '4')
    assert.equal(await p.textContent('#safePercent'), '4%')
    await tab('key')
    await p.keyboard.press('ArrowDown')
    assert.match(await p.textContent('#signal'), /Forward one line/)
    await tab('assistant')
    await shot('settings-assistant', '#preferences')
    await click('#useKey')
    await p.fill('#xaiKey', 'fake-test-credential')
    await click('#connectGrok')
    await p.waitForSelector('#disconnectGrok')
    assert.ok(!(await readFile(join(dir, 'assistant.bin'))).includes('fake-test-credential'))
    await click('#settingsClose')
    await click('#assistantButton')
    await p.setInputFiles('#aiAttach', {
      name: 'Rehearsal.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('We took the long way home\nThere was no one on the road'),
    })
    await p.fill('#aiPrompt', 'Mark the first verse in this file.')
    await click('#aiSend')
    await p.waitForSelector('.proposal')
    assert.equal(await p.inputValue('#showText'), '')
    const requests = await app.evaluate(() => globalThis.requests)
    assert.match(JSON.stringify(requests[0]), /Rehearsal.txt/)
    assert.doesNotMatch(JSON.stringify(requests[0]), /Paper Planes/)
    assert.match(JSON.stringify(requests[1]), /Paper Planes/)
    await shot('assistant-review', '#assistantPanel')
    await click('.proposal button')
    assert.match(await p.inputValue('#showText'), /\[Verse 1\]/)
    assert.ok(await p.isEnabled('#applyShow'))
    await p.fill('#aiPrompt', 'Demo band')
    await click('#lookup')
    await click('.proposal summary:has-text("Demo band")')
    await click('.proposal button:has-text("Add to setlist")')
    await click('#aiClose')
    await p.waitForSelector('#assistantPanel', { state: 'hidden' })
    assert.equal(await p.textContent('#aiLog'), '')
    await assert.rejects(
      p.evaluate(() => window.prompi.assistant('lyrics', { query: 'demo' })),
      /closed/,
    )
    await click('#setTab')
    assert.ok(await p.locator('#timeline .trackname:has-text("DEMO")').count())
    await click('#edit')
    await p.fill('#text', 'A first line\n\nA second line')
    await click('#confirm')
    await app.evaluate(() => {
      globalThis.requests = []
      globalThis.fetch = async (_, init) => {
        globalThis.requests.push(JSON.parse(init.body))
        const delta = JSON.stringify({
          cues: [
            { line: 1, label: 'Verse 1' },
            { line: 3, label: 'Chorus' },
          ],
        })
        return new Response(
          'data: ' +
            JSON.stringify({ type: 'response.output_text.delta', delta }) +
            '\n\ndata: {"type":"response.completed"}\n\n',
        )
      }
    })
    await click('#assistantButton')
    const draft = async () => {
      await click('.intro button:has-text("Turn my setlist")')
      await click('#aiSend')
      await p.waitForSelector('.proposal button:has-text("Replace show draft")')
    }
    await draft()
    assert.match(await p.textContent('.proposal pre'), /# DEMO\nExample line/)
    assert.equal(await app.evaluate(() => globalThis.requests.length), 0)
    await click('.intro button:has-text("Format the current song")')
    await click('#aiSend')
    await click('.proposal button:has-text("Replace song")')
    await p.waitForSelector('#aiLog :text("Saved changes")')
    assert.equal(await app.evaluate(() => globalThis.requests.length), 1)
    await click('.proposal button:has-text("Replace show draft")')
    await p.waitForSelector('#aiLog :text("The setlist changed")')
    await click('#aiClose')
    await click('#assistantButton')
    await draft()
    assert.doesNotMatch(await p.inputValue('#showText'), /A second line/)
    await click('.proposal button:has-text("Replace show draft")')
    assert.match(
      await p.inputValue('#showText'),
      /\[Verse 1\]\nA first line\n\n\[Chorus\]\nA second line/,
    )
    assert.ok(await p.isEnabled('#applyShow'))
    assert.equal(await app.evaluate(() => globalThis.requests.length), 1)
    await click('#aiClose')
    await app.evaluate(() => {
      globalThis.fetch = (_, init) =>
        new Promise((resolve, reject) => {
          globalThis.pending = true
          init.signal.addEventListener('abort', () => {
            globalThis.cancelled = true
            reject(Error('Cancelled'))
          })
        })
    })
    await click('#assistantButton')
    await p.fill('#aiPrompt', 'Read the setlist')
    await click('#aiSend')
    for (let i = 0; i < 50 && !(await app.evaluate(() => globalThis.pending)); i++)
      await p.waitForTimeout(20)
    await p.keyboard.press('Escape')
    await p.waitForSelector('#assistantPanel', { state: 'hidden' })
    assert.ok(await app.evaluate(() => globalThis.cancelled))
    await click('#settings')
    await tab('assistant')
    await click('#disconnectGrok')
    await p.waitForSelector('#assistantButton', { state: 'hidden' })
    await app.evaluate(({ shell }) => {
      shell.openExternal = async (url) => {
        globalThis.grokBrowser = url
      }
      globalThis.fetch = async (url, init) => {
        if (url === 'https://auth.x.ai/oauth2/device/code')
          return Response.json({
            device_code: 'private-device-code',
            user_code: 'TEST-1234',
            verification_uri_complete: 'https://accounts.x.ai/device?user_code=TEST-1234',
            expires_in: 1800,
            interval: 1,
          })
        if (url === 'https://auth.x.ai/oauth2/token')
          return Response.json({
            access_token: 'test-access',
            refresh_token: 'test-refresh',
            expires_in: 3600,
          })
        if (url === 'https://auth.x.ai/oauth2/revoke') return new Response(null, { status: 200 })
        if (init.headers.Authorization !== 'Bearer test-access') throw Error('Unexpected token')
        if (url === 'https://cli-chat-proxy.grok.com/v1/models')
          return Response.json({ models: [{ model: 'grok-4.7' }] })
        if (url === 'https://cli-chat-proxy.grok.com/v1/responses')
          return new Response(
            'data: {"type":"response.output_text.delta","delta":"Subscription reply"}\n\ndata: {"type":"response.completed"}\n\n',
          )
        throw Error('Unexpected destination')
      }
    })
    await click('#grokOAuth')
    await p.waitForSelector('#grokCode')
    assert.equal(await p.textContent('#grokCode'), 'TEST-1234')
    assert.equal(
      await app.evaluate(() => globalThis.grokBrowser),
      'https://accounts.x.ai/device?user_code=TEST-1234',
    )
    await click('#settingsClose')
    await p.waitForFunction(() => !document.getElementById('grokCode').textContent)
    assert.ok(await p.isHidden('#assistantButton'))
    await click('#settings')
    await tab('assistant')
    await click('#grokOAuth')
    await p.waitForSelector('#disconnectGrok')
    assert.equal(await p.textContent('#disconnectGrok'), 'Sign out of Grok')
    assert.ok(!(await readFile(join(dir, 'assistant.bin'))).includes('test-refresh'))
    await click('#settingsClose')
    await click('#assistantButton')
    await p.fill('#aiPrompt', 'Test Grok')
    await click('#aiSend')
    await p.waitForSelector('#aiLog :text("Subscription reply")')
    await click('#aiClose')
    await click('#settings')
    await tab('assistant')
    await click('#disconnectGrok')
    await p.waitForSelector('#assistantButton', { state: 'hidden' })
    assert.deepEqual(errors, [])
  },
)

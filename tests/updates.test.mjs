import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import updates from '../desktop/updates.cjs'
const { selectRelease, checkLatest, download, createUpdates } = updates
const bytes = Buffer.from('test release asset')
const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex')
const version = '0.10.0'
const release = {
  tag_name: 'v' + version,
  draft: false,
  prerelease: false,
  assets: ['Prompi-0.10.0-Windows-x64-Setup.exe', 'Prompi-mac-arm64.zip', 'Prompi-mac-x64.zip'].map(
    (name) => ({
      name,
      state: 'uploaded',
      size: bytes.length,
      digest,
      browser_download_url: 'https://example.com/file',
    }),
  ),
}
const win = selectRelease(release, '0.4.0', 'win32', 'x64')
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'prompi-updates-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }))
  return dir
}
test('numeric version ordering, platform selection and fixed repository', () => {
  assert.equal(
    win.url,
    'https://github.com/Vodozine/Prompi/releases/download/v0.10.0/Prompi-0.10.0-Windows-x64-Setup.exe',
  )
  for (const current of ['0.10.0', '1.0.0', '0.10.1'])
    assert.equal(selectRelease(release, current, 'win32', 'x64'), null)
  for (const arch of ['arm64', 'x64'])
    assert.equal(selectRelease(release, '0.9.0', 'darwin', arch).name, 'Prompi-mac-' + arch + '.zip')
  for (const bad of [
    { draft: true },
    { prerelease: true },
    { tag_name: 'v0.10.0-beta.1' },
    { tag_name: '../bad' },
    { assets: [] },
    { assets: [{ ...release.assets[0], digest: null }] },
  ]) {
    assert.throws(() => selectRelease({ ...release, ...bad }, '0.4.0', 'win32', 'x64'))
  }
})
test('empty channel is distinct from missing repo, current version and rate limiting', async () => {
  const check = (request) => checkLatest('1.0.0', 'win32', 'x64', request)
  const missing = () => new Response(null, { status: 404 })
  assert.equal(
    (await check((url) => (url.endsWith('/latest') ? missing() : Response.json([])))).status,
    'empty',
  )
  await assert.rejects(check(missing), /unavailable/)
  await assert.rejects(
    check(() => new Response(null, { status: 403 })),
    /limited/,
  )
  assert.equal((await check(() => Response.json(release))).status, 'current')
})
test('untrusted redirects, corrupted and truncated downloads fail closed and leave no installer', async (t) => {
  const dir = await folder(t)
  const file = join(dir, win.name)
  for (const response of [
    Response.redirect('https://github.com.example.com/asset'),
    Response.redirect('http://github.com/asset'),
    new Response('short'),
    new Response(Buffer.alloc(bytes.length)),
    new Response(Buffer.alloc(bytes.length + 1)),
  ]) {
    await assert.rejects(
      download(
        win,
        file,
        () => {},
        new AbortController().signal,
        () => response,
      ),
    )
    assert.deepEqual(await readdir(dir), [])
  }
})
test('cancelled transfers remove partial files', async (t) => {
  const dir = await folder(t)
  const controller = new AbortController()
  await assert.rejects(
    download(
      win,
      join(dir, win.name),
      () => controller.abort(),
      controller.signal,
      () => new Response(bytes),
    ),
  )
  assert.deepEqual(await readdir(dir), [])
})
test('explicit install requires a second verification and an idle app', async (t) => {
  const dir = await folder(t)
  let idle = false,
    quit = false,
    started = false,
    percent = 0
  const app = {
    isPackaged: true,
    getVersion: () => '0.4.0',
    getPath: () => dir,
    quit: () => {
      quit = true
    },
  }
  const { run } = createUpdates(
    { app, installed: true, canRestart: () => idle, progress: (n) => (percent = n) },
    {
      platform: 'win32',
      arch: 'x64',
      request: (url) =>
        String(url) === win.url
          ? Response.redirect('https://release-assets.githubusercontent.com/asset')
          : String(url).endsWith('/asset')
            ? new Response(bytes)
            : Response.json(release),
      launch: (file, args) => {
        assert.ok(file.startsWith(join(dir, 'updates')))
        assert.ok(
          args.includes('/SILENT') && args.includes('/NORESTART') && args.includes('/PROMPIUPDATE=1'),
        )
        started = true
        const child = new EventEmitter()
        child.unref = () => {}
        queueMicrotask(() => child.emit('spawn'))
        return child
      },
    },
  )
  await assert.rejects(run('install'))
  assert.equal((await run('check')).status, 'available')
  assert.equal((await run('download')).status, 'ready')
  assert.equal(percent, 100)
  await assert.rejects(run('install'), /Stop playback/)
  const file = join(dir, 'updates', (await readdir(join(dir, 'updates')))[0])
  idle = true
  await writeFile(file, Buffer.alloc(bytes.length))
  await assert.rejects(run('install'), /changed/)
  assert.ok(!started && !quit)
  await writeFile(file, bytes)
  await run('install')
  assert.ok(started && quit)
})
test('Mac and standalone Windows downloads reveal verified files without launching them', async (t) => {
  const dir = await folder(t)
  for (const platform of ['win32', 'darwin']) {
    let saved
    const app = { isPackaged: true, getVersion: () => '0.4.0', getPath: () => dir }
    const { run } = createUpdates(
      {
        app,
        installed: false,
        progress: () => {},
        shell: { showItemInFolder: (file) => (saved = file) },
      },
      {
        platform,
        arch: 'x64',
        request: (url) =>
          String(url).endsWith('/latest') ? Response.json(release) : new Response(bytes),
      },
    )
    assert.equal((await run('check')).canInstall, false)
    assert.equal((await run('download')).status, 'saved')
    assert.deepEqual(await readFile(saved), bytes)
    await assert.rejects(run('install'))
  }
})

const { createHash, randomUUID } = require('node:crypto')
const { createReadStream } = require('node:fs')
const fs = require('node:fs/promises')
const { join, dirname } = require('node:path')
const { pipeline } = require('node:stream/promises')
const { spawn } = require('node:child_process')
const { once } = require('node:events')

const repo = 'Vodozine/Prompi'
const endpoint = 'https://api.github.com/repos/' + repo + '/releases'
const cdns = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
])
const maxDownload = 512 * 1024 * 1024

function versionParts(version) {
  if (!/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(version))
    throw Error('Expected a stable major.minor.patch version.')
  return version.split('.').map(Number)
}

function selectRelease(release, current, platform, arch) {
  if (release.draft || release.prerelease || typeof release.tag_name !== 'string')
    throw Error('GitHub did not return a stable release.')
  const version = release.tag_name.replace(/^v/, '')
  const installed = versionParts(current)
  const diff = versionParts(version)
    .map((n, i) => n - installed[i])
    .find((n) => n !== 0)
  if (!(diff > 0)) return null
  let name
  if (platform === 'win32' && arch === 'x64') name = 'Prompi-' + version + '-Windows-x64-Setup.exe'
  else if (platform === 'darwin' && ['arm64', 'x64'].includes(arch)) name = 'Prompi-mac-' + arch + '.zip'
  else throw Error('No update package for this platform.')
  const asset = release.assets?.find((a) => a.name === name && a.state === 'uploaded')
  if (!asset) throw Error('Version ' + version + ' has no matching download yet.')
  if (
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > maxDownload ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
  )
    throw Error('GitHub did not supply a valid file size and SHA-256 digest.')
  // Never use an arbitrary download URL, filename or command supplied by the renderer or release notes.
  const url = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/' + name
  return { version, name, size: asset.size, digest: asset.digest, url }
}

async function checkLatest(current, platform, arch, request = fetch) {
  const options = {
    redirect: 'error',
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Prompi/' + current },
    signal: AbortSignal.timeout(15000),
  }
  const response = await request(endpoint + '/latest', options)
  if (response.status === 404) {
    // Distinguish an empty public channel from a missing or inaccessible repository.
    const list = await request(endpoint + '?per_page=1', options)
    if (list.ok) return { status: 'empty' }
    throw Error('The Prompi release channel is unavailable.')
  }
  if ([403, 429].includes(response.status)) throw Error('GitHub limited update checks. Try again later.')
  if (!response.ok) throw Error('GitHub could not check for updates (HTTP ' + response.status + ').')
  const release = selectRelease(await response.json(), current, platform, arch)
  return release ? { status: 'available', release } : { status: 'current' }
}

async function download(release, file, progress, signal, request = fetch) {
  let url = new URL(release.url)
  let response
  for (let i = 0; i < 5; i++) {
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !cdns.has(url.hostname))
      throw Error('Unexpected GitHub download location.')
    response = await request(url, { redirect: 'manual', signal })
    if (![301, 302, 303, 307, 308].includes(response.status)) break
    await response.body?.cancel()
    if (!response.headers.has('location')) throw Error('Invalid GitHub redirect.')
    url = new URL(response.headers.get('location'), url)
  }
  if (response.status !== 200 || !response.body) throw Error('The release download is unavailable.')
  let received = 0,
    previous = -1
  const hash = createHash('sha256')
  async function* chunks() {
    for await (const chunk of response.body) {
      received += chunk.length
      if (received > release.size) throw Error('Update exceeds the published size.')
      hash.update(chunk)
      const percent = Math.floor((received * 100) / release.size)
      if (percent !== previous) progress(percent)
      previous = percent
      yield chunk
    }
  }
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await pipeline(chunks(), handle.createWriteStream(), { signal })
    if (received !== release.size || 'sha256:' + hash.digest('hex') !== release.digest)
      throw Error('Download verification failed. Try again.')
  } catch (error) {
    await handle.close()
    await fs.unlink(file).catch(() => {})
    throw error
  }
}

async function verifyFile(file, release) {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of createReadStream(file)) {
    size += chunk.length
    if (size > release.size) throw Error('The downloaded installer changed.')
    hash.update(chunk)
  }
  if (size !== release.size || 'sha256:' + hash.digest('hex') !== release.digest)
    throw Error('The downloaded installer changed.')
}

function createUpdates(
  { app, shell, installed, progress, canRestart },
  { platform = process.platform, arch = process.arch, request = fetch, launch = spawn } = {},
) {
  const version = app.getVersion()
  const cache = join(app.getPath('userData'), 'updates')
  const canInstall = platform === 'win32' && app.isPackaged && installed
  let release,
    ready,
    busy = false,
    controller
  // Only remove our own older installer downloads, never the user's Downloads folder.
  const cleanup =
    canInstall &&
    fs
      .readdir(cache)
      .then((names) =>
        Promise.all(
          names
            .filter((name) => /^Prompi-[0-9a-f-]{36}\.exe$/.test(name))
            .map((name) => fs.unlink(join(cache, name))),
        ),
      )
      .catch(() => {})
  async function run(action) {
    if (action === 'cancel') {
      controller?.abort()
      return
    }
    if (busy) throw Error('An update is already in progress.')
    busy = true
    try {
      if (action === 'check') {
        await cleanup
        if (ready) await fs.unlink(ready).catch(() => {})
        ready = release = null
        const result = await checkLatest(version, platform, arch, request)
        release = result.release
        return { status: result.status, version: release?.version, size: release?.size, canInstall }
      }
      if (action === 'download' && release && !ready) {
        controller = new AbortController()
        const folder = canInstall
          ? cache
          : await fs.mkdtemp(join(app.getPath('downloads'), 'Prompi-' + release.version + '-'))
        const file = join(folder, canInstall ? 'Prompi-' + randomUUID() + '.exe' : release.name)
        try {
          await fs.mkdir(folder, { recursive: true })
          await download(
            release,
            file,
            progress,
            AbortSignal.any([controller.signal, AbortSignal.timeout(600000)]),
            request,
          )
        } catch (error) {
          if (!canInstall) await fs.rmdir(folder).catch(() => {})
          throw error
        }
        if (!canInstall) {
          shell.showItemInFolder(file)
          return { status: 'saved' }
        }
        ready = file
        return { status: 'ready' }
      }
      if (action === 'install' && ready && canInstall) {
        await verifyFile(ready, release)
        if (!canRestart()) throw Error('Stop playback and disconnect the presenter display first.')
        const child = launch(
          ready,
          ['/SP-', '/SILENT', '/NORESTART', '/PROMPIUPDATE=1', '/DIR=' + dirname(process.execPath)],
          { detached: true, stdio: 'ignore', cwd: cache },
        )
        await once(child, 'spawn')
        child.unref()
        app.quit()
        return { status: 'installing' }
      }
      throw Error('Check for updates again.')
    } catch (error) {
      if (controller?.signal.aborted) return { status: 'cancelled' }
      if (error.name === 'TimeoutError' || error.name === 'AbortError')
        throw Error('GitHub timed out. Please retry.')
      if (error.message === 'fetch failed') throw Error('Could not reach GitHub. Check your connection.')
      throw error
    } finally {
      controller = null
      busy = false
    }
  }
  return { run, version }
}
module.exports = { createUpdates, selectRelease, checkLatest, download, verifyFile }

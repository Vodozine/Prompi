const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { pathToFileURL } = require('node:url')
const { validateProduction, mediaKind, mediaKinds } = require('../ui/production.mjs')
const { readSet } = require('../ui/model.mjs')

const magic = Buffer.from('PROMPI01')
const maxHeader = 256 * 1024 * 1024

function validate(data) {
  validateProduction(data.production)
  if (readSet(data.set).mode || (data.show && readSet(data.show).mode !== 'show'))
    throw Error('Invalid show documents.')
}

// A length-prefixed manifest followed by sequential, uncompressed media. Never
// load a video into memory or use archive filenames as destination paths.
async function readBytes(file, bytes) {
  const buffer = Buffer.alloc(bytes)
  let offset = 0
  while (offset < bytes) {
    const { bytesRead } = await file.read(buffer, offset, bytes - offset)
    if (!bytesRead) throw Error('The portable show is incomplete.')
    offset += bytesRead
  }
  return buffer
}
async function copyBytes(input, output, size) {
  const hash = createHash('sha256')
  while (size > 0) {
    const data = await readBytes(input, Math.min(size, 1024 * 1024))
    await output.writeFile(data)
    hash.update(data)
    size -= data.length
  }
  return hash.digest()
}

async function exportProduction(file, data, paths, portable) {
  validate(data)
  const links = [...new Set(data.production.clips.map((c) => c.link))]
  const entries = []
  for (const link of links) {
    const source = paths[link]
    if (source && path.resolve(source) === path.resolve(file))
      throw Error('Choose a different filename.')
    if (!portable) continue
    const clip = data.production.clips.find((c) => c.link === link)
    const stat = source && (await fs.stat(source).catch(() => null))
    if (!stat?.isFile() || !stat.size || mediaKind(source) !== clip.kind)
      throw Error('Relink missing media before export: ' + clip.name)
    entries.push({ link, size: stat.size })
  }
  const manifest = Buffer.from(JSON.stringify({ data, portable, entries }))
  if (manifest.length > maxHeader) throw Error('Show documents exceed 256 MB before media.')
  const size = Buffer.alloc(4)
  size.writeUInt32LE(manifest.length)
  const temp = file + '.' + randomUUID() + '.tmp'
  const handle = await fs.open(temp, 'wx')
  try {
    try {
      await handle.writeFile(Buffer.concat([magic, size, manifest]))
      for (const entry of entries) {
        const input = await fs.open(paths[entry.link], 'r')
        try {
          const digest = await copyBytes(input, handle, entry.size)
          if ((await input.stat()).size !== entry.size) throw Error('Media changed during export.')
          await handle.writeFile(digest)
        } finally {
          await input.close()
        }
      }
      await handle.sync()
    } finally {
      await handle.close()
    }
    await fs.rename(temp, file)
  } catch (e) {
    await fs.rm(temp, { force: true })
    throw e
  }
}

async function importProduction(file, directory) {
  const handle = await fs.open(file, 'r')
  let folder
  try {
    const head = await readBytes(handle, 12)
    const length = head.readUInt32LE(8)
    if (!head.subarray(0, 8).equals(magic) || length > maxHeader)
      throw Error('Invalid Prompi production.')
    const { data, portable, entries } = JSON.parse((await readBytes(handle, length)).toString())
    validate(data)
    const links = [...new Set(data.production.clips.map((c) => c.link))]
    if (
      typeof portable !== 'boolean' ||
      !Array.isArray(entries) ||
      entries.length !== (portable ? links.length : 0)
    )
      throw Error('Invalid media list.')
    let expected = 12 + length
    for (const [i, entry] of entries.entries()) {
      if (entry.link !== links[i] || !Number.isSafeInteger(entry.size) || entry.size <= 0)
        throw Error('Invalid media entry.')
      expected += entry.size + 32
    }
    if (expected !== (await handle.stat()).size) throw Error('Incomplete or damaged show.')
    const paths = {}
    if (entries.length) {
      await fs.mkdir(directory, { recursive: true })
      folder = await fs.mkdtemp(path.join(directory, 'show-'))
    }
    for (const entry of entries) {
      const clips = data.production.clips.filter((c) => c.link === entry.link)
      const link = randomUUID()
      const target = path.join(folder, link + '.' + clips[0].name.split('.').pop().toLowerCase())
      const output = await fs.open(target, 'wx')
      try {
        const digest = await copyBytes(handle, output, entry.size)
        if (!digest.equals(await readBytes(handle, 32)))
          throw Error('Damaged media: ' + clips[0].name)
      } finally {
        await output.close()
      }
      paths[link] = target
      for (const clip of clips) clip.link = link
    }
    return { data, paths }
  } catch (e) {
    if (folder) await fs.rm(folder, { force: true, recursive: true })
    throw e
  } finally {
    await handle.close()
  }
}

function createMedia(main, directory, dialog, write) {
  const registry = path.join(directory, 'media-links.json')
  const media = path.join(directory, 'Show Media')
  let paths
  async function handle(action, value) {
    if (!paths)
      paths = await fs.readFile(registry, 'utf8').then(JSON.parse, (e) => {
        if (e.code !== 'ENOENT') throw e
        return {}
      })
    if (action === 'resolve') {
      const result = {}
      for (const clip of value) {
        const source = paths[clip.link]
        if (
          source &&
          mediaKind(source) === clip.kind &&
          (await fs.stat(source).catch(() => null))?.isFile()
        )
          result[clip.id] = pathToFileURL(source).href
      }
      return result
    }
    if (action === 'pick' || action === 'drop') {
      const files =
        action === 'drop'
          ? value
          : (
              await dialog.showOpenDialog(main(), {
                title: 'Choose stage media',
                properties: value ? ['openFile'] : ['openFile', 'multiSelections'],
                filters: [
                  {
                    name: 'Stage media',
                    extensions: value ? mediaKinds[value] : Object.values(mediaKinds).flat(),
                  },
                ],
              })
            ).filePaths
      const selected = []
      for (const file of files) {
        const kind = mediaKind(file)
        if (!kind || !path.isAbsolute(file) || !(await fs.stat(file)).isFile())
          throw Error('Choose local videos, images or music.')
        const link = Object.keys(paths).find((k) => paths[k] === file) || randomUUID()
        paths[link] = file
        selected.push({ link, name: path.basename(file), kind })
      }
      write(registry, JSON.stringify(paths))
      return selected
    }
    if (action === 'open') {
      const { filePaths, canceled } = await dialog.showOpenDialog(main(), {
        title: 'Open a production',
        properties: ['openFile'],
        filters: [{ name: 'Prompi production', extensions: ['prompishow', 'prompilink'] }],
      })
      if (canceled) return
      const { response } = await dialog.showMessageBox(main(), {
        type: 'question',
        message: 'Replace the setlist, Full Show and visuals?',
        detail:
          'This replaces the current autosave. Portable media will be unpacked to the local Prompi library.',
        buttons: ['Cancel', 'Open show'],
        defaultId: 0,
        cancelId: 0,
      })
      if (response !== 1) return
      const loaded = await importProduction(filePaths[0], media)
      Object.assign(paths, loaded.paths)
      write(registry, JSON.stringify(paths))
      return loaded.data
    }
    if (action === 'save' || action === 'pack') {
      const ext = action === 'pack' ? 'prompishow' : 'prompilink'
      const title = ((value.fullShow && value.show?.title) || value.set.title).replace(
        /[^\p{L}\p{N} _-]/gu,
        '_',
      )
      const { filePath, canceled } = await dialog.showSaveDialog(main(), {
        defaultPath: title + '.' + ext,
        filters: [{ name: action === 'pack' ? 'Portable show' : 'Linked show', extensions: [ext] }],
      })
      if (canceled) return false
      await exportProduction(filePath, value, paths, action === 'pack')
      return true
    }
    throw Error('Unknown media action.')
  }
  return handle
}
module.exports = { createMedia, exportProduction, importProduction }

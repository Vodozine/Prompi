import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, readFile, writeFile, rm, readdir } from 'node:fs/promises'
import {
  newProduction,
  newScreen,
  areaFor,
  placement,
  validateProduction,
} from '../ui/production.mjs'
import { exportProduction, importProduction } from '../desktop/media.cjs'
import { demo, readSet, showFile } from '../ui/model.mjs'

test('panorama crops one image over two screens including the gap', () => {
  const p = newProduction(),
    a = p.screens[0],
    b = newScreen(a.group, 'Right', 1800)
  p.screens.push(b)
  assert.equal(areaFor(p, b), b)
  p.groups[0].panorama = true
  const area = areaFor(p, b)
  assert.equal(area.w, 3400)
  assert.deepEqual(placement(a, area, 3400, 900, 'cover'), { x: 0, y: 0, w: 2.125, h: 1 })
  assert.deepEqual(placement(b, area, 3400, 900, 'cover'), { x: -1.125, y: 0, w: 2.125, h: 1 })
  b.w = 0
  assert.throws(() => validateProduction(p), /Invalid/)
})

test('linked shows preserve cues, portable shows pack media once and detect corruption', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'prompi-media-'))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }))
  const set = demo()
  const p = newProduction(),
    link = crypto.randomUUID()
  const item = {
    id: crypto.randomUUID(),
    name: 'scene.mp4',
    link,
    kind: 'video',
    ending: 'loop',
    blackout: 'pause',
    fit: 'cover',
  }
  p.clips.push(item, { ...item, id: crypto.randomUUID() })
  const song = (set.songs[0].visualKey = crypto.randomUUID())
  p.cues.push({ song, group: p.groups[0].id, clip: item.id })
  const data = { production: p, set, show: showFile(set.songs[0]) }
  const source = join(dir, 'original.mp4'),
    packed = join(dir, 'show.prompishow'),
    linked = join(dir, 'show.prompilink')
  const bytes = Buffer.alloc(2400000, 12)
  bytes[2345678] = 123
  await writeFile(source, bytes)
  await exportProduction(linked, data, { [link]: source }, false)
  const library = join(dir, 'library')
  assert.deepEqual((await importProduction(linked, library)).data, data)
  await exportProduction(packed, data, { [link]: source }, true)
  const raw = await readFile(packed)
  assert.equal(raw.includes(Buffer.from(dir)), false)
  assert.ok(raw.length < bytes.length + 10000)
  await rm(source)
  await assert.rejects(exportProduction(packed, data, { [link]: source }, true), /Relink/)
  const loaded = await importProduction(packed, library)
  const [first, second] = loaded.data.production.clips
  assert.equal(first.link, second.link)
  assert.notEqual(first.link, link)
  assert.deepEqual(await readFile(loaded.paths[first.link]), bytes)
  assert.equal(readSet(loaded.data.set).songs[0].visualKey, song)
  raw[raw.length - 100] ^= 1
  await writeFile(packed, raw)
  await assert.rejects(importProduction(packed, library), /Damaged/)
  assert.equal((await readdir(library)).length, 1)
})

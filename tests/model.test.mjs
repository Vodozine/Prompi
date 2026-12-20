import test from 'node:test'
import assert from 'node:assert/strict'
import {
  defaults,
  demo,
  lines,
  midiKey,
  move,
  readSet,
  solo,
  displayedLine,
  stepDuration,
  songLength,
} from '../ui/model.mjs'

test('PDF timing depends on page proportions, while editable text uses actual lines', () => {
  const song = {
    text: 'One\nTwo',
    pages: [
      { width: 100, height: 150 },
      { width: 200, height: 100 },
    ],
  }
  assert.equal(songLength(song), 48)
  song.useText = true
  assert.equal(songLength(song), 2)
})

test('portable sets reject external page links and invalid page dimensions', () => {
  const set = demo()
  set.version = 2
  const page = { width: 900, height: 1200, src: 'https://example.org/file' }
  set.songs[0].pages = [page]
  assert.throws(() => readSet(set), /Invalid PDF/)
  page.src = 'data:image/webp;base64,AAAA'
  page.width = 0
  assert.throws(() => readSet(set), /Invalid PDF/)
})

test('one-line step eases in and out while normal scrolling continues', () => {
  const steps = [{ at: 100, delta: 1 }]
  const line = (fraction) => displayedLine(3, steps, 100 + fraction * stepDuration)
  assert.equal(line(0), 2)
  assert.ok(line(0.25) > 2 && line(0.25) < 2.25)
  assert.equal(line(0.5), 2.5)
  assert.ok(line(0.75) > 2.75 && line(0.75) < 3)
  assert.equal(line(1), 3)
  assert.equal(displayedLine(3.25, steps, 100 + stepDuration / 2), 2.75)
  assert.equal(displayedLine(3.5, steps, 100 + stepDuration), 3.5)
})

test('overlapping taps preserve the visible position and finish at the exact target', () => {
  const steps = [
    { at: 0, delta: 1 },
    { at: stepDuration / 2, delta: 1 },
  ]
  assert.equal(displayedLine(2, steps, stepDuration / 2), 0.5)
  assert.equal(displayedLine(2, steps, stepDuration), 1.5)
  assert.equal(displayedLine(2, steps, 2 * stepDuration), 2)
  assert.equal(displayedLine(0, [{ at: 0, delta: -0.25 }], stepDuration / 2), 0.125)
})

test('movement preserves identity, set membership and ordering of other songs', () => {
  for (let from = 0; from < 7; from++)
    for (let to = 0; to < 7; to++) {
      const { songs } = demo()
      const item = songs[from]
      const rest = songs.filter((s) => s !== item)
      assert.equal(move(songs, item.id, to), from !== to)
      assert.equal(songs[to], item)
      assert.deepEqual(
        songs.filter((s) => s !== item),
        rest,
      )
    }
})
test('reject invalid positions, files, and speeds', () => {
  const set = demo()
  assert.equal(move(set.songs, set.songs[0].id, -1), false)
  assert.equal(move(set.songs, 'missing', 0), false)
  for (const value of [null, {}, { ...set, version: 3 }, { ...set, songs: [null] }]) {
    assert.throws(() => readSet(value))
  }
  set.songs[0].speed = 0
  assert.throws(() => readSet(set))
})
test('setlists round-trip without trusting imported IDs', () => {
  const set = demo()
  set.songs.push(set.songs[0])
  const imported = readSet(JSON.parse(JSON.stringify(set)))
  assert.notEqual(imported.songs[0].id, imported.songs.at(-1).id)
  assert.equal(imported.songs[0].text, set.songs[0].text)
  assert.deepEqual(lines('one\r\n\r\ntwo\rthree\n'), ['one', '', 'two', 'three'])
})
test('MIDI ignores releases and clock, differentiates channel and message type', () => {
  for (const input of [[0x80, 1, 90], [0x90, 1, 0], [0xb0, 1, 0], [0xf8]])
    assert.equal(midiKey(input), undefined)
  assert.equal(midiKey([0x92, 60, 127]), 'Note 60 · Ch 3')
  assert.equal(midiKey([0xb0, 64, 127]), 'CC 64 · Ch 1')
  assert.equal(midiKey([0xcf, 1]), 'PC 1 · Ch 16')
})
test('common pedal pairs have a hands-free solo preset', () => {
  for (const [left, right] of [
    ['ArrowUp', 'ArrowDown'],
    ['ArrowLeft', 'ArrowRight'],
    ['PageUp', 'PageDown'],
    ['Space', 'Enter'],
  ]) {
    assert.equal(solo[left], 'toggle')
    assert.equal(solo[right], 'next')
    assert.ok(defaults[left] && defaults[right])
  }
})

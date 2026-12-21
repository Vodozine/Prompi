import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chaptersFor,
  moveChapter,
  pageSlices,
  showTextForReader,
  markPage,
  sectionsFor,
  moveSection,
} from '../ui/chapters.mjs'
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
  continuousSet,
  editedPosition,
  showFile,
} from '../ui/model.mjs'

test('continuous set keeps local line numbers and inserts one title step between songs', () => {
  const pages = [{ width: 640, height: 320, src: 'image' }]
  const sequence = continuousSet([
    { title: 'One', text: 'A\nB' },
    { title: 'Two', pages, image: true, text: 'unused' },
    { title: 'Three', text: 'C', useText: true, pages },
  ])
  assert.deepEqual(
    sequence.map((s) => [s.start, s.length]),
    [
      [0, 3],
      [3, 13],
      [16, 1],
    ],
  )
  assert.equal(sequence[1].pages, pages)
  assert.equal(sequence[1].text, undefined)
  assert.equal(sequence[2].pages, undefined)
})

test('live script edits track insertions, removals and replacements around the reading line', () => {
  const script = 'one\ntwo\nthree\nfour'
  assert.equal(editedPosition(script, 'new\n' + script, 2.35), 3.35)
  assert.equal(editedPosition(script, 'one\nthree\nfour', 2.5), 1.5)
  assert.equal(editedPosition(script, 'one\ntwo\nchanged\nfour', 2.5), 2.5)
  assert.equal(editedPosition(script, 'one\ntwo\nfour', 2.5), 2)
  assert.equal(editedPosition(script, 'new\n' + script + '\nend', 2.5), 3.5)
  assert.equal(editedPosition(script, script + '\nmore', 0), 0)
})

test('setlist banners are optional embedded images and cannot point to external files', () => {
  const set = demo()
  assert.equal(readSet(set).banner, undefined)
  for (const banner of [
    'https://example.org/banner.jpg',
    'file:///photo.png',
    {},
    'data:text/html,hi',
  ])
    assert.throws(() => readSet({ ...set, banner }), /Invalid setlist banner/)
})

test('a Full Show file holds exactly one script', () => {
  const file = showFile(demo().songs[0])
  assert.equal(readSet(file).mode, 'show')
  assert.throws(() => readSet({ ...file, songs: [] }))
  assert.throws(() => readSet({ ...file, songs: demo().songs }))
})

test('chapter moves keep the same lyric and fractional offset, including duplicate song names', () => {
  const text = '# One\na\n[Verse]\nb\n# Two\nc\n# One\nd\ne'
  for (let from = 0; from < 3; from++)
    for (let to = 0; to < 3; to++)
      for (const line of [1, 3, 5, 7, 8]) {
        const show = { text }
        const next = moveChapter(show, from, to, line + 0.25)
        assert.equal(next % 1, 0.25)
        assert.equal(lines(show.text)[Math.floor(next)], lines(text)[line])
        assert.equal(chaptersFor(show).length, 3)
      }
  const opening = { title: 'Opening', text: 'First line\n# Finale\nLast line' }
  assert.equal(moveChapter(opening, 0, 1, 0.5), 3.5)
  assert.equal(showTextForReader(opening.text), '[Finale]\nLast line\n[Opening]\nFirst line')
})

test('duplicate choruses move independently with their lyrics, within one song', () => {
  const show = { text: '# A\n[Verse]\nOne\n\n[Chorus]\nTwo\n\n[Chorus]\nThree\n# B\n[Verse]\nFour' }
  const [chapter] = chaptersFor(show)
  assert.equal(moveSection(show, chapter, 2, 0, 8.25), 2.25)
  assert.equal(
    show.text,
    '# A\n[Chorus]\nThree\n\n[Verse]\nOne\n\n[Chorus]\nTwo\n# B\n[Verse]\nFour',
  )
  assert.equal(moveSection(show, chapter, 0, 2, 0.5), 0.5)
  assert.equal(chaptersFor(show)[1].start, 9)
  const song = { text: 'Lead in\n[Bridge]\nRest' }
  assert.equal(moveSection(song, chaptersFor(song)[0], 1, 0, 0.3), 3.3)
  assert.equal(song.text, '[Bridge]\nRest\n[Opening]\nLead in')
})

test('page sections travel with the song through edits and export', () => {
  const show = demo().songs[0]
  show.pages = [{ width: 100, height: 100, src: 'data:image/webp;base64,AAAA' }]
  markPage(show, 0, 'section', 'Verse')
  markPage(show, 6, 'section', 'Chorus')
  markPage(show, 12, 'title', 'Second')
  markPage(show, 18, 'section', 'End')
  const [chapter] = chaptersFor(show)
  assert.equal(moveSection(show, chapter, 1, 0, 7.25), 1.25)
  assert.equal(moveChapter(show, 0, 1, 1.25), 13.25)
  const song = readSet(showFile(show)).songs[0]
  assert.deepEqual(
    song.pageChapters.map((c) => c.source),
    [12, 18, 6, 0],
  )
  assert.deepEqual(
    sectionsFor(song, chaptersFor(song)[1]).map((s) => s.title),
    ['Chorus', 'Verse'],
  )
  assert.deepEqual(
    pageSlices(song.pages, song.pageChapters).map((p) => p.top),
    [0.5, 0.75, 0.25, 0],
  )
})

test('reordering page chapters preserves all source pixels and round-trips the cut points', () => {
  const show = demo().songs[0]
  show.pages = [100, 200].map((height) => ({
    width: 100,
    height,
    src: 'data:image/webp;base64,AAAA',
  }))
  show.pageChapters = [0, 12, 48].map((source) => ({ title: String(source), source }))
  assert.equal(moveChapter(show, 1, 0, 26.5), 14.5)
  const restored = readSet(showFile(show)).songs[0]
  assert.deepEqual(restored.pageChapters, show.pageChapters)
  const parts = pageSlices(restored.pages, restored.pageChapters)
  assert.deepEqual(
    parts.map((p) => [p.height, p.top, p.bottom]),
    [
      [100, 0.5, 1],
      [200, 0, 0.5],
      [100, 0, 0.5],
      [200, 0.5, 1],
    ],
  )
  for (const source of [0, -1, 72, '2', null]) {
    show.pageChapters[0].source = source
    assert.throws(() => readSet(showFile(show)))
  }
})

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

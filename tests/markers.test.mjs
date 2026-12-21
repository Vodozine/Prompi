import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changedMarkers, draftMarkers, markerEdit, moveDraft } from '../ui/markers.mjs'

test('private navigation only lists changed outlines and keeps repeated cues distinct', () => {
  const applied = '# One\n[Verse]\nFirst\n# Two\n[Chorus]\nSecond'
  const edit = applied.replace('First', 'New first line')
  assert.deepEqual(changedMarkers(applied, edit), [])
  const draft = edit + '\n[Bridge]\nThird\n[Chorus]\nSecond'
  const markers = changedMarkers(applied, draft)
  assert.deepEqual(
    markers.map((m) => m.name),
    ['Two', 'Chorus', 'Bridge', 'Chorus'],
  )
  assert.equal(markers[1].start, draft.indexOf('[Chorus]'))
  assert.equal(markers[3].start, draft.lastIndexOf('[Chorus]'))
})

test('outline moves whole songs and keeps sections and blank separators in their own song', () => {
  const text = '\n# One\n[Verse]\nA\n\n[Chorus]\nB\n# Two\n[Verse]\nC\n'
  const swap = moveDraft(text, '1', 1, 0)
  assert.equal(swap.result, '\n# One\n[Chorus]\nB\n\n[Verse]\nA\n# Two\n[Verse]\nC\n')
  assert.equal(swap.order.indexOf(6), 3)
  assert.equal(moveDraft(text, '1', 1, 2), undefined)
  assert.equal(moveDraft(text, '2', 0, 1), undefined)
  const songs = moveDraft(swap.result, 'songs', 0, 1)
  assert.equal(songs.result, '\n# Two\n[Verse]\nC\n# One\n[Chorus]\nB\n\n[Verse]\nA\n')
  assert.equal(moveDraft(songs.result, 'songs', 1, 0).result, swap.result)
})

function mark(text, offset, kind) {
  const edit = markerEdit(text, offset, kind)
  if (!edit) return text
  return text.slice(0, edit.start) + edit.value + text.slice(edit.end)
}

test('mouse markers keep lyrics and convert standalone labels', () => {
  const lyrics = 'Ljósið\nFirst line\n(bridge\nNext line'
  const song = mark(lyrics, 3, 'Song')
  assert.equal(song, '# ' + lyrics)
  assert.equal(mark(song, 0, 'Remove'), lyrics)
  const verse = mark(song, song.indexOf('line'), 'Verse')
  assert.equal(verse, '# Ljósið\n[Verse 1]\nFirst line\n(bridge\nNext line')
  const bridge = mark(verse, verse.indexOf('bridge'), 'Bridge')
  assert.equal(bridge, verse.replace('(bridge', '[Bridge]'))
  assert.equal(mark(bridge, bridge.indexOf('Bridge'), 'Remove'), verse.replace('(bridge\n', ''))
  assert.equal(mark(bridge, bridge.indexOf('Next'), 'Remove'), bridge)
  assert.equal(mark('Title\n\nLine', 6, 'Song'), 'Title\n# New song\nLine')
  assert.equal(mark('Line', 0, 'Custom'), '[Section]\nLine')
})

test('verse numbers restart at each song and respect existing numbers', () => {
  const script = '# First\n[Verse 4]\nLine'
  assert.equal(mark(script, script.length, 'Verse'), '# First\n[Verse 4]\n[Verse 5]\nLine')
  const song = script + '\n# Second\nLine'
  assert.equal(mark(song, song.indexOf('Second'), 'Verse'), script + '\n# Second\n[Verse 1]\nLine')
  assert.equal(mark(song, song.length, 'Verse'), script + '\n# Second\n[Verse 1]\nLine')
  assert.equal(mark(song, song.indexOf('Second'), 'Intro'), script + '\n# Second\n[Intro]\nLine')
  assert.equal(mark('Verse 2:\nLine', 2, 'Verse'), '[Verse 2]\nLine')
})

test('draft outline keeps exact textarea offsets for repeated sections in long scripts', () => {
  const text = '\n# Star ✨\n[Chorus]\n' + '🌙\n'.repeat(7000) + '[Chorus]\nLast'
  const markers = draftMarkers(text)
  assert.deepEqual(
    markers.map((m) => m.name),
    ['Star ✨', 'Chorus', 'Chorus'],
  )
  assert.equal(markers[0].song, true)
  assert.equal(markers[2].song, false)
  assert.equal(markers[2].start, text.lastIndexOf('[Chorus]'))
  assert.equal(markers[2].length, 8)
})

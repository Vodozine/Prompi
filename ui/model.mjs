export const actions = {
  toggle: 'Play / pause',
  next: 'Next song',
  prev: 'Previous song',
  down: 'Forward one line',
  up: 'Back one line',
  faster: 'Speed up',
  slower: 'Slow down',
  home: 'Restart song',
  stage: 'Stage mode',
}
export const defaults = {
  Space: 'toggle',
  Enter: 'toggle',
  ArrowRight: 'next',
  ArrowLeft: 'prev',
  PageDown: 'next',
  PageUp: 'prev',
  ArrowDown: 'down',
  ArrowUp: 'up',
  Equal: 'faster',
  Minus: 'slower',
  NumpadAdd: 'faster',
  NumpadSubtract: 'slower',
  Home: 'home',
  KeyF: 'stage',
  MediaPlayPause: 'toggle',
  MediaTrackNext: 'next',
  MediaTrackPrevious: 'prev',
}
export const solo = {
  ...defaults,
  ArrowUp: 'toggle',
  ArrowDown: 'next',
  PageUp: 'toggle',
  PageDown: 'next',
  ArrowLeft: 'toggle',
  Enter: 'next',
}

export function midiKey([status, id, value]) {
  const type = status >> 4
  const channel = (status & 15) + 1
  if (type === 9 && value > 0) return 'Note ' + id + ' · Ch ' + channel
  if (type === 11 && value >= 64) return 'CC ' + id + ' · Ch ' + channel
  if (type === 12) return 'PC ' + id + ' · Ch ' + channel
}

// Insert at the specified final index. Transport selection is always by id.
export function move(songs, id, index) {
  const from = songs.findIndex((song) => song.id === id)
  if (from < 0 || index < 0 || index >= songs.length || from === index) return false
  songs.splice(index, 0, songs.splice(from, 1)[0])
  return true
}
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// Each tap contributes one independent ease, so a second tap doesn't interrupt
// the first or restart it at zero velocity. The target already includes both.
export const stepDuration = 320
export function displayedLine(target, steps, now) {
  for (const { at, delta } of steps) {
    const remaining = clamp(1 - (now - at) / stepDuration, 0, 1)
    target -= delta * remaining * remaining * (3 - 2 * remaining)
  }
  return target
}

// Browsers on a LAN HTTP origin lack randomUUID. Song IDs only need local uniqueness.
export const songId = () =>
  crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
export const song = (title, text, speed = 18) => ({ id: songId(), title, text, speed })

// A fixed fraction of page width keeps scrolling independent of monitor size.
export function pdfSteps(pages) {
  return Math.ceil(24 * pages.reduce((sum, page) => sum + page.height / page.width, 0))
}
export const inPageView = (s) => !!s?.pages && !s.useText
export const songLength = (s) => (inPageView(s) ? pdfSteps(s.pages) : lines(s.text).length)

// The next title occupies the final beat of the outgoing song. Song-local
// lyric and page positions still start at zero, including after reordering.
export function continuousSet(songs) {
  let start = 0
  return songs.map((song, i) => {
    const length = songLength(song) + Number(i < songs.length - 1)
    const content = inPageView(song)
      ? { pages: song.pages, cuts: song.pageChapters, image: !!song.image }
      : { text: song.text }
    const entry = { ...content, title: song.title, start, length }
    start += length
    return entry
  })
}

function embeddedImage(src) {
  return typeof src === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/]+={0,2}$/.test(src)
}

function restoreSong(s) {
  const item = song(s.title, s.text, s.speed)
  // Cue references travel with a song. Playback IDs are still generated locally.
  if (typeof s.visualKey === 'string' && /^[a-f0-9-]{36}$/.test(s.visualKey))
    item.visualKey = s.visualKey
  if (!('pages' in s)) return item
  if (!Array.isArray(s.pages) || !s.pages.length) throw Error('Invalid PDF pages.')
  item.pages = s.pages.map((page) => {
    const { width, height, src } = page ?? {}
    if (
      ![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 4096) ||
      !embeddedImage(src)
    ) {
      throw Error('Invalid PDF page.')
    }
    return { width, height, src }
  })
  item.useText = !!s.useText && !!s.text.trim()
  if (s.image === true) item.image = true
  if (s.pageChapters !== undefined) {
    const seen = new Set()
    const end = pdfSteps(item.pages)
    if (!Array.isArray(s.pageChapters)) throw Error('Invalid page chapters.')
    item.pageChapters = s.pageChapters.map(({ title, source, section }, i) => {
      if (
        (title !== undefined && (typeof title !== 'string' || !title.trim())) ||
        (section !== undefined && (typeof section !== 'string' || !section.trim())) ||
        (!title && (!i || !section)) ||
        !Number.isFinite(source) ||
        source < 0 ||
        source >= end ||
        seen.has(source)
      )
        throw Error('Invalid page chapter.')
      seen.add(source)
      return {
        source,
        ...(title && { title: title.trim() }),
        ...(section && { section: section.trim() }),
      }
    })
    if (!seen.has(0)) throw Error('Missing first page chapter.')
  }
  return item
}

export function readSet(data) {
  if (
    ![1, 2].includes(data?.version) ||
    !Array.isArray(data.songs) ||
    typeof data.title !== 'string' ||
    !data.title.trim() ||
    data.songs.some(
      (s) =>
        !s ||
        typeof s.title !== 'string' ||
        !s.title.trim() ||
        typeof s.text !== 'string' ||
        !Number.isFinite(s.speed) ||
        s.speed < 4 ||
        s.speed > 90,
    )
  ) {
    throw Error('Invalid or unsupported Prompi setlist.')
  }
  const set = { version: data.version, title: data.title, songs: data.songs.map(restoreSong) }
  if (data.mode === 'show') {
    if (set.songs.length !== 1) throw Error('Full Show needs exactly one script.')
    set.mode = 'show'
  } else if (data.banner !== undefined) {
    if (!embeddedImage(data.banner)) throw Error('Invalid setlist banner.')
    set.banner = data.banner
  }
  return set
}
export function showFile(script) {
  return { version: script.pages ? 2 : 1, mode: 'show', title: script.title, songs: [script] }
}

export function setlistText(songs) {
  if (!songs.length) throw Error('Add songs to the setlist first.')
  const missing = songs.find((s) => !s.text.trim())
  if (missing)
    throw Error('Add a text transcript for “' + missing.title + '” before creating a Full Show.')
  return songs.map((s) => '# ' + s.title + '\n' + s.text.trim()).join('\n')
}

// Keep the fractional progress through a line. Respect unchanged runs first,
// then look for the closest matching line between separate edits.
export function editedPosition(before, after, position) {
  const from = lines(before)
  const to = lines(after)
  const i = Math.floor(position)
  const delta = to.length - from.length
  let start = 0
  while (start < from.length && from[start] === to[start]) start++
  if (i < start || start === from.length) return position
  let end = from.length
  while (end > start && end + delta > start && from[end - 1] === to[end + delta - 1]) end--
  if (i >= end) return position + delta
  if (end + delta === start) return start
  let target = clamp(i, start, end + delta - 1)
  let distance = Infinity
  for (let j = start; j < end + delta; j++) {
    if (to[j] === from[i] && Math.abs(j - i) < distance) {
      target = j
      distance = Math.abs(j - i)
    }
  }
  return target + (position - i)
}
export function lines(text) {
  return text.trim().split(/\r\n?|\n/)
}
export function demo() {
  return {
    version: 1,
    title: 'Friday Night Live',
    songs: [
      song(
        'Northern Lights',
        `[Verse 1]
We took the long way home
Past the last of the streetlights
The radio was fading out
You were singing every line

[Verse 2]
I pulled over by the water
You drew a map across the sky
All the roads that led us nowhere
Brought us here tonight

[Chorus]
Oh, the northern lights
Rolling like a wave
I can feel the whole world turning
When you say my name

[Bridge]
Leave the engine running
Leave the door open wide
We can stay until the morning
Finds us on the other side

[Chorus]
Oh, the northern lights
Rolling like a wave
I can feel the whole world turning
When you say my name`,
      ),
      song(
        'Paper Planes',
        `[Verse 1]
Fold the corners, make it fly
From the window to the street
All the things I meant to say
Landed right there at your feet

[Chorus]
Paper planes and borrowed time
Your handwriting next to mine
If the wind can read the signs
All the letters will arrive

[Verse 2]
On the steps outside the station
You unfold a little wing
In the middle of the paper
Is a song we used to sing

[Repeat chorus]`,
        16,
      ),
      song(
        'Slow Motion',
        `[Piano intro]
Watch the dust above the keys
Hanging in the afternoon
You and I in slow motion
In the quiet of this room

[Chorus]
Let the hours run away
Let the evening take its time
There's a little daylight left
In the space between the blinds

[Instrumental]

[Chorus]
Let the hours run away
Let the evening take its time
There's a little daylight left
In the space between the blinds`,
        12,
      ),
      song(
        'Into the Blue',
        `[Count in • 4]
Cut the rope and let it go
White sails on the horizon
Every wave a little higher
Every minute closer now

[Chorus]
Into the blue, into the blue
Where the ocean has no end
I've got a compass pointing north
I've got a letter from a friend

[Guitar solo • 8 bars]

[Repeat chorus]`,
        20,
      ),
      song(
        'The Long Road',
        `[Acoustic]
These boots remember every stone
On the long road out of town
A little dust, a little rain
A little more to carry now

[Chorus]
Meet me at the county line
Where the old bridge used to stand
Bring the stories you remember
I'll bring the old brass band

[Outro]
Walk with me a little longer
Walk me all the way back home`,
        14,
      ),
      song(
        'Afterglow',
        `[Verse]
There's a light behind the curtain
There's a shadow on the floor
There's a song inside this building
That the walls are singing for

[Chorus]
In the afterglow
When the house lights come alive
Keep the rhythm in your fingers
Keep the melody inside

[Audience singalong]
In the afterglow
In the afterglow
Keep the melody inside`,
      ),
      song(
        'One More Night',
        `[Encore]
One more night before we go
One more chorus nice and slow
One more chance to hear you sing
Louder than a thousand strings

[Chorus • together]
Take the sound out in the street
Take the beat beneath your feet
Take it with you when you go
One more night before we go

[Thank the audience]`,
        15,
      ),
    ],
  }
}

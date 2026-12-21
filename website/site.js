const $ = (s) => document.querySelector(s)
const all = (s) => [...document.querySelectorAll(s)]
const icon = (name) =>
  '<svg aria-hidden="true" class="icon" data-icon="' + name + '"><use href="#glyph-' + name + '"/></svg>'
for (const i of all('i[data-icon]')) i.outerHTML = icon(i.dataset.icon)
for (const wave of all('.wave')) {
  wave.setAttribute('aria-hidden', 'true')
  wave.innerHTML = [4, 8, 14, 8, 22, 12, 16, 7, 4]
    .map((n, i) => '<i style="height:' + n + 'px;animation-delay:-' + i * 0.33 + 's"></i>')
    .join('')
}
const nav = $('#nav')
function menu(open) {
  nav.classList.toggle('open', open)
  $('#nav-toggle').setAttribute('aria-expanded', open)
  $('#nav-toggle').innerHTML = icon(open ? 'x' : 'menu')
}
$('#nav-toggle').onclick = () => menu(!nav.classList.contains('open'))
document.addEventListener('click', (e) => {
  if (nav.classList.contains('open') && !e.composedPath().includes($('#nav-toggle'))) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav.classList.contains('open')) {
    menu(false)
    $('#nav-toggle').focus()
  }
})

for (const dialog of all('dialog')) {
  dialog.querySelector('.close').onclick = () => dialog.close()
  dialog.addEventListener('click', (e) => {
    const b = dialog.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
      dialog.close()
  })
}
for (const button of all('[data-get]'))
  button.onclick = () => $('#download').showModal()
function enlarge(image) {
  pauseTour()
  const full = $('#lightbox img')
  full.src = image.src
  full.alt = image.alt
  $('#lightbox').classList.toggle('preview-full', !!image.closest('.preview-image'))
  $('#lightbox').showModal()
  $('#lightbox').scrollLeft =
    image.closest('.shot') && steps[current].x
      ? steps[current].x * 0.01 * full.clientWidth - $('#lightbox').clientWidth / 2
      : 0
}
$('#hero-app').onclick = () =>
  enlarge($('#on-air').classList.contains('second-song') ? $('.handoff') : $('#hero-app img'))
$('.shot').onclick = () => enlarge($('#slide .reference'))
for (const panel of all('#preview article')) {
  const controls = [...panel.querySelectorAll('.preview-options button')]
  const images = panel.querySelectorAll('img')
  const zoom = panel.querySelector('.preview-image')
  controls.forEach((button, index) => {
    button.onclick = () => {
      controls.forEach((item, i) => {
        item.setAttribute('aria-pressed', i === index)
        images[i].hidden = i !== index
      })
      zoom.setAttribute('aria-label', 'Enlarge screenshot of ' + button.textContent)
    }
  })
  zoom.onclick = () => enlarge(zoom.querySelector('img:not([hidden])'))
}

// Each animation also has a full-size app capture. X sets its initial scroll on phones.
const chapters = [
  [
    'Full Show',
    'audio-lines',
    [
      [
        'chapters',
        'One script for the whole show',
        'Open a script in Full Show or choose Copy lyrics to Full Show from the setlist menu. Drag songs into order and fold away Live script to see more of the show.',
        21,
        38,
      ],
      [
        'live-edit',
        'Change a line mid-song',
        'Use Find line to locate the current lyric. Type your correction privately, then choose Apply live. Both screens update without restarting the song.',
        16,
        72,
      ],
      [
        'sections',
        'Move a chorus',
        'Click the playing song to jump to a section or an individual lyric. Drag a chorus or choose Play next to queue it without losing the current line.',
        15,
        35,
      ],
      [
        'editor',
        'Mark up a long script',
        'Choose Edit show for a full-window editor. Click a title and choose Song, or click a lyric and choose Verse, Chorus or Bridge. Search the script and drag markers in the outline. Apply live when ready.',
        36,
        35,
      ],
    ],
  ],
  [
    'Setlists',
    'list-music',
    [
      [
        'files',
        'Start a setlist',
        'Open the menu beside the set title and choose New setlist. Name it for the gig. Export any set you want to keep before replacing it.',
        13,
        23,
      ],
      [
        'write',
        'Bring in your lyrics',
        'Drop text or Markdown files into Prompi, or choose New Song to write from scratch. Short lines scroll evenly. Put [Chorus] on a line of its own to mark a cue.',
        48,
        46,
      ],
      [
        'queue',
        'Take a request',
        'Right-click any song and choose Play next. Prompi moves it directly after the current song while the lyrics keep moving.',
        12,
        55,
      ],
      [
        'order',
        'Change the running order',
        'Drag songs by their handles or use Alt or Option with the arrow keys. The segments under the set title show relative song lengths. Select one to jump there.',
        10,
        20,
      ],
      [
        'continuous',
        'Roll into the next song',
        'Turn on Continuous play under the setlist banner. The next title scrolls in below the final lyric. When the first line reaches the guide, Prompi picks up the new song’s speed.',
        46,
        45,
      ],
    ],
  ],
  [
    'PDFs',
    'file-text',
    [
      [
        'pdf',
        'Roll through page breaks',
        'Import a PDF before the show. Prompi trims blank top and bottom margins and joins the pages into one scroll. Chords, notation and scans keep their layout. Use Aa to invert bright pages.',
        73.5,
        4,
      ],
      [
        'convert',
        'Switch to editable lyrics',
        'Open the PDF menu and select Editable text for line-by-line control. Check the extracted line breaks. Image-only scans need page view or manually entered lyrics. Switching views restarts the song.',
        36,
        13,
      ],
    ],
  ],
  [
    'Reading',
    'sliders-horizontal',
    [
      [
        'guide',
        'Find your sightline',
        'Open Aa to set the type size, alignment and reading height. Choose Arrows only to hide the band and border, then set the arrow size and color.',
        71.5,
        36,
      ],
      [
        'speed',
        'Set the pace',
        'Select the speed beside Play to set each song’s pace. Text uses lines per minute and PDFs use fixed steps. Blank lines and cues take the same time as a lyric line.',
        79.5,
        87,
      ],
      [
        'prompi',
        'Follow the performer',
        'Space starts or pauses the scroll. Up and Down glide by one line even during playback. Tap again to move farther, or use the timeline to seek directly.',
        69,
        94,
      ],
    ],
  ],
  [
    'Solo',
    'mic-vocal',
    [
      [
        'pedals',
        'Map a footswitch',
        'Pair a Bluetooth remote or plug in a USB keyboard pedal. In Controls, test each switch. Solo pedals replaces your mappings with Play and Next. For MIDI, enable listening and use + beside an action.',
        44,
        27.5,
      ],
      [
        'stage',
        'Go full screen',
        'Press F for Stage Mode. Keep Prompi focused so the pedals can control playback. Continuous play works here too. Press Escape to return to the operator view.',
      ],
    ],
  ],
  [
    'Backstage',
    'monitor-play',
    [
      [
        'output',
        'Connect a second screen',
        'Extend the desktop across two monitors. Choose Output on the operator screen and select the performer’s display. It opens at the current song and line.',
        72,
        29,
      ],
      [
        'live',
        'Run the show backstage',
        'Keep the setlist, timing and playback controls with the operator. Output Live confirms the feed. For prompter glass, Mirror flips only the performer’s view.',
        61,
        4,
      ],
      [
        'optics',
        'Set up a TV prompter',
        'Open the TV tab. Check the words through the glass and mirror, flip or rotate the presenter’s feed. Increase Safe area if the TV cuts off the edges.',
        12,
        32,
      ],
      [
        'clean',
        'Check the stage feed',
        'The performer sees the words and the guide against black. Both displays follow the same source line, even when the screen sizes differ.',
      ],
      [
        'compose',
        'Send a private cue',
        'With output live, open Message. Type a note, choose a duration and press Send. You can keep scrolling while you type.',
        56,
        24,
      ],
      [
        'message',
        'One more chorus',
        'The amber bubble stays clear of the reading line. It disappears after 10 seconds by default. Replace it, clear it early or choose Until cleared. Messages stay out of saved shows.',
      ],
      [
        'blackout',
        'Take a break',
        'Blackout hides the feed and clears any message. Cue the next song, then choose Restore lyrics. Stop output closes the stage window and reveals the desktop.',
        84,
        4,
      ],
    ],
  ],
  [
    'Export',
    'folder-open',
    [
      [
        'files',
        'Pack the show',
        'Choose Export setlist to save a portable .prompi file with songs, speeds and prepared PDF pages. Open it on another computer and check its pedal mappings before soundcheck.',
        13,
        31,
      ],
      [
        'prompi',
        'Return to rehearsal',
        'Prompi autosaves locally and reopens paused at the start of the selected song. Restore previous set can undo the last removal or set replacement in this session. Export again after changes.',
        19,
        14,
      ],
    ],
  ],
]
const steps = chapters.flatMap(([name, , items]) =>
  items.map(([image, title, detail, x, y]) => ({ name, image, title, detail, x, y })),
)
let paintStep
let current = 0,
  elapsed = 0,
  since = 0,
  animation = 0
const chapterBar = $('.chapters'),
  segments = $('.segments')
for (const [name, symbol] of chapters) {
  const button = document.createElement('button')
  button.innerHTML = icon(symbol) + name
  button.onclick = () => go(steps.findIndex((s) => s.name === name))
  chapterBar.append(button)
}
steps.forEach((s, i) => {
  const button = document.createElement('button')
  button.title = s.title
  button.setAttribute('aria-label', s.title)
  button.onclick = () => go(i)
  segments.append(button)
})
function renderStep() {
  const s = steps[current]
  for (const b of chapterBar.children) b.setAttribute('aria-pressed', b.textContent === s.name)
  Array.from(segments.children).forEach((b, i) => {
    if (i === current) b.setAttribute('aria-current', 'step')
    else b.removeAttribute('aria-current')
    b.style.setProperty('--progress', i < current ? 1 : 0)
  })
  $('.step').textContent =
    s.name + '   /   ' + String(current + 1).padStart(2, '0') + ' of ' + steps.length
  $('#caption').textContent = s.title
  $('#details').textContent = s.detail
  const image = new Image()
  image.className = 'reference'
  image.hidden = true
  image.alt = s.title + ' in Prompi'
  image.src = 'images/' + s.image + '.png'
  $('#slide').replaceChildren(image)
  paintStep = workflowScene($('#slide'), s, songs, icon)
  paintStep(reduced.matches ? 0.78 : 0)
  const upcoming = steps[current + 1]
  if (upcoming) new Image().src = 'images/' + upcoming.image + '.png'
  $('#prev').disabled = current === 0
  $('#next').disabled = current === steps.length - 1
}
function tourLabel() {
  $('#tour-play').innerHTML = animation
    ? icon('pause') + 'Pause tour'
    : icon('play') +
      (current === steps.length - 1 && elapsed >= duration() ? 'Replay tour' : 'Play tour')
}
function duration() {
  return 3400 + steps[current].detail.length * 47
}
function pauseTour() {
  if (animation) cancelAnimationFrame(animation)
  animation = 0
  tourLabel()
}
function go(index) {
  if (index < 0 || index >= steps.length) return
  current = index
  elapsed = 0
  since = performance.now()
  renderStep()
  if (tourVisible && !reduced.matches && !animation) playTour()
  tourLabel()
}
function tick(t) {
  elapsed += Math.max(0, t - since)
  since = t
  segments.children[current].style.setProperty('--progress', Math.min(1, elapsed / duration()))
  paintStep(Math.min(1, elapsed / duration()))
  if (elapsed >= duration()) {
    if (current === steps.length - 1) return pauseTour()
    go(current + 1)
  }
  animation = requestAnimationFrame(tick)
}
function playTour() {
  if (animation) return
  if (current === steps.length - 1 && elapsed >= duration()) {
    current = 0
    elapsed = 0
    renderStep()
  }
  since = performance.now()
  animation = requestAnimationFrame(tick)
  tourLabel()
}
$('#prev').onclick = () => go(current - 1)
$('#next').onclick = () => go(current + 1)
$('#tour-play').onclick = () => (animation ? pauseTour() : playTour())
$('#watch').onclick = (e) => {
  e.preventDefault()
  go(0)
  playTour()
  const target = innerHeight < $('#workflows').offsetHeight - 110 ? chapterBar : $('#workflows')
  target.scrollIntoView({ block: 'start' })
}
$('#workflows').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' && current > 0) go(current - 1)
  if (e.key === 'ArrowRight' && current < steps.length - 1) go(current + 1)
})

// Small interactive rehearsal of the Prompi transport, with no access to local devices.
const songs = [
  {
    title: 'Northern Lights',
    lines: [
      '[Verse 1]',
      'We took the long way home',
      'Past the last of the streetlights',
      'The radio was fading out',
      'You were singing every line',
      '',
      '[Verse 2]',
      'I pulled over by the water',
      'You drew a map across the sky',
      'All the roads that led us nowhere',
      'Brought us here tonight',
      '',
      '[Chorus]',
      'Oh, the northern lights',
      'Rolling like a wave',
      'I can feel the whole world turning',
      'When you say my name',
      '',
      '[Bridge]',
      'Leave the engine running',
      'Leave the door open wide',
      'We can stay until the morning',
      'Finds us on the other side',
      '',
      '[Chorus]',
      'Oh, the northern lights',
      'Rolling like a wave',
      'I can feel the whole world turning',
      'When you say my name',
    ],
    speed: 18,
  },
  {
    title: 'Paper Planes',
    lines: [
      '[Verse 1]',
      'Fold the corners, make it fly',
      'From the window to the street',
      'All the things I meant to say',
      'Landed right there at your feet',
      '',
      '[Chorus]',
      'Paper planes and borrowed time',
      'Your handwriting next to mine',
      'If the wind can read the signs',
      'All the letters will arrive',
      '',
      '[Verse 2]',
      'On the steps outside the station',
      'You unfold a little wing',
      'In the middle of the paper',
      'Is a song we used to sing',
      '',
      '[Repeat chorus]',
    ],
    speed: 16,
  },
  {
    title: 'Slow Motion',
    lines: [
      '[Piano intro]',
      'Watch the dust above the keys',
      'Hanging in the afternoon',
      'You and I in slow motion',
      'In the quiet of this room',
      '',
      '[Chorus]',
      'Let the hours run away',
      'Let the evening take its time',
      "There's a little daylight left",
      'In the space between the blinds',
      '',
      '[Instrumental]',
      '',
      '[Chorus]',
      'Let the hours run away',
      'Let the evening take its time',
      "There's a little daylight left",
      'In the space between the blinds',
    ],
    speed: 12,
  },
]
const player = $('#player'),
  lyrics = $('#lyrics'),
  toggle = $('[data-action="play"]')
let song = 0,
  line = 0,
  playing = false,
  frameId = 0,
  last = 0,
  stepsInFlight = [],
  timer
const track = () => songs[song]
function draw(now) {
  const shown = stepsInFlight.reduce((pos, { at, delta }) => {
    const t = Math.max(0, Math.min(1, 1 - (now - at) / 320))
    return pos - delta * t * t * (3 - 2 * t)
  }, line)
  for (let i = 0; i < lyrics.children.length; i++)
    lyrics.children[i].style.transform = 'translateY(' + (i - shown) * 100 + '%)'
}
function paintControls() {
  toggle.innerHTML = icon(playing ? 'pause' : 'play')
  toggle.setAttribute('aria-label', playing ? 'Pause' : 'Play')
  $('#song').textContent = track().title
  $('#rate').textContent = track().speed + ' lines/min'
  $('[data-action="previous"]').disabled = song === 0
  $('[data-action="next"]').disabled = song === songs.length - 1
}
function selectSong(n) {
  song = n
  playing = false
  line = 0
  stepsInFlight = []
  lyrics.replaceChildren()
  for (const value of track().lines) {
    const el = document.createElement('div')
    if (value.startsWith('[')) el.className = 'section'
    el.textContent = value.replace(/[\[\]]/g, '')
    lyrics.append(el)
  }
  paintControls()
  draw(performance.now())
}
function scrollLyrics(t) {
  stepsInFlight = stepsInFlight.filter((step) => t - step.at < 320)
  if (playing) {
    line = Math.min(track().lines.length, line + (Math.max(0, t - last) * track().speed) / 60000)
    if (line >= track().lines.length) {
      playing = false
      paintControls()
    }
  }
  last = t
  draw(t)
  frameId = playing || stepsInFlight.length ? requestAnimationFrame(scrollLyrics) : 0
}
function act(action) {
  const now = performance.now()
  if (action === 'play') {
    if (line >= track().lines.length) {
      line = 0
      stepsInFlight = []
    }
    playing = !playing
    last = now
  } else if (action === 'up' || action === 'down') {
    const target = Math.min(track().lines.length, Math.max(0, line + (action === 'up' ? -1 : 1)))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) line = target
    else stepsInFlight.push({ at: now, delta: target - line })
    line = target
  } else if (action === 'previous' && song > 0) selectSong(song - 1)
  else if (action === 'next' && song < songs.length - 1) selectSong(song + 1)
  else if (action === 'slower' || action === 'faster')
    track().speed = Math.max(4, Math.min(90, track().speed + (action === 'slower' ? -1 : 1)))
  paintControls()
  draw(now)
  if (!frameId) frameId = requestAnimationFrame(scrollLyrics)
}
all('[data-action]').forEach((b) => (b.onclick = () => act(b.dataset.action)))
$('#demoOrientation').onchange = (event) => {
  $('.screen').style.transform = event.target.value
}
player.addEventListener('keydown', (e) => {
  if (e.target.closest('form,select') || e.metaKey || e.ctrlKey || e.altKey) return
  const action = {
    Space: 'play',
    ArrowUp: 'up',
    ArrowDown: 'down',
    ArrowLeft: 'previous',
    ArrowRight: 'next',
    Minus: 'slower',
    Equal: 'faster',
    NumpadAdd: 'faster',
    NumpadSubtract: 'slower',
  }[e.code]
  if (action) {
    e.preventDefault()
    if (!e.repeat || action !== 'play') act(action)
  }
})
function clearCue() {
  clearTimeout(timer)
  $('#bubble').hidden = true
  $('#send').textContent = 'Send'
}
$('#message').oninput = () => {
  $('#send').textContent = 'Send'
  $('#send').disabled = !$('#message').value.trim()
}
$('#cue').onsubmit = (e) => {
  e.preventDefault()
  if ($('#send').textContent === 'Clear') return clearCue()
  const message = $('#message').value.trim()
  if (!message || !$('#curtain').hidden) return
  clearCue()
  $('#bubble').textContent = message
  $('#bubble').hidden = false
  $('#send').textContent = 'Clear'
  timer = setTimeout(clearCue, 10000)
}
$('#blackout').onclick = () => {
  const blank = $('#curtain').hidden
  $('#curtain').hidden = !blank
  $('#blackout').setAttribute('aria-pressed', blank)
  $('#blackout').textContent = blank ? 'Restore' : 'Blackout'
  $('#message').disabled = blank
  $('#send').disabled = blank || !$('#message').value.trim()
  clearCue()
}
selectSong(0)
function stopDemo() {
  if (playing) act('play')
}
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) stopDemo()
}).observe(player)
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function setupStudio() {
  const feed = $('#studio-feed')
  const scroll = $('.studio-scroll')
  const modes = all('.studio-options button')
  const viewpoints = all('.studio-views button')
  const safe = $('#studio-safe')
  const cue = $('#studio-cue')
  const black = $('#studio-black')
  const play = $('#studio-play')
  let orientation = 2,
    throughGlass = true,
    blank = false,
    running = !reduced.matches,
    visible = false
  scroll.append(scroll.firstElementChild.cloneNode(true))
  $('#studio-shot').onclick = () => enlarge($('#studio-shot img'))
  function align() {
    // The bottom-mounted screen reflects vertically. Compose that reflection with the selected feed.
    const horizontal = Boolean(orientation & 1)
    const vertical = Boolean(orientation & 2) !== throughGlass
    feed.style.transform =
      'rotateY(' + (horizontal ? 180 : 0) + 'deg) rotateX(' + (vertical ? 180 : 0) + 'deg)'
    modes.forEach((b, i) => b.setAttribute('aria-pressed', i === orientation))
    viewpoints.forEach((b, i) => b.setAttribute('aria-pressed', Boolean(i) === throughGlass))
  }
  modes.forEach(
    (b, i) =>
      (b.onclick = () => {
        orientation = i
        align()
      }),
  )
  viewpoints.forEach(
    (b, i) =>
      (b.onclick = () => {
        throughGlass = Boolean(i)
        align()
      }),
  )
  safe.oninput = () => {
    feed.style.scale = 1 - safe.valueAsNumber / 50
    $('#studio-percent').textContent = safe.value + '%'
  }
  function message(show) {
    $('#studio-message').hidden = !show
    cue.setAttribute('aria-pressed', show)
    cue.textContent = show ? 'Clear cue' : 'Cue camera 2'
  }
  cue.onclick = () => message($('#studio-message').hidden)
  black.onclick = () => {
    blank = !blank
    feed.style.visibility = blank ? 'hidden' : 'visible'
    black.setAttribute('aria-pressed', blank)
    $('#tally').textContent = blank ? 'Blank' : 'Preview'
    black.textContent = blank ? 'Restore' : 'Blackout'
    cue.disabled = blank
    message(false)
  }
  function playback() {
    scroll.style.animationPlayState = running && visible ? 'running' : 'paused'
    play.innerHTML = icon(running ? 'pause' : 'play')
    play.setAttribute('aria-label', running ? 'Pause script' : 'Play script')
  }
  play.onclick = () => {
    running = !running
    playback()
  }
  reduced.addEventListener('change', () => {
    running = !reduced.matches
    playback()
  })
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    playback()
  }).observe(feed.parentElement)
  align()
  safe.oninput()
  playback()
}
setupStudio()
let tourVisible = false,
  resumeTour = !reduced.matches
go(0)
startPreview(songs, icon, reduced)
new IntersectionObserver(
  ([entry]) => {
    const inView = entry.intersectionRatio >= 0.3
    if (tourVisible === inView) return
    tourVisible = inView
    if (!tourVisible) {
      resumeTour = Boolean(animation)
      pauseTour()
    } else if (resumeTour && !reduced.matches) {
      playTour()
    }
  },
  { threshold: 0.3 },
).observe($('.shot'))
reduced.addEventListener('change', () => {
  resumeTour = !reduced.matches
  if (reduced.matches) {
    pauseTour()
    paintStep(0.78)
  } else if (tourVisible) playTour()
})
const entrance = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    entrance.unobserve(entry.target)
    if (reduced.matches) continue
    const parts = entry.target.querySelectorAll(
      '.kicker,h2,.chapters,.intro p,.keys div,details,#player,.outro button',
    )
    parts.forEach((part, i) =>
      part.animate(
        [
          { opacity: 0, transform: 'translateY(28px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 620, delay: i * 64, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' },
      ),
    )
  }
})
all('.feature,.outro').forEach((el) => entrance.observe(el))
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseTour()
    stopDemo()
  }
})

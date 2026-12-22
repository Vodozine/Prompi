import {
  actions,
  defaults,
  solo,
  midiKey,
  move,
  clamp,
  song,
  songId,
  editedPosition,
  readSet,
  showFile,
  setlistText,
  lines,
  inPageView,
  songLength,
  continuousSet,
  demo,
  displayedLine,
  stepDuration,
} from './model.mjs'
import { createReader, orientationTransform } from './reader.mjs'
import { imageFile, importImage } from './images.mjs'
import { setupEditor, selectInEditor, changedMarkers } from './markers.mjs'
import { setupSongJump, songChapter } from './song-jump.mjs'
import {
  chaptersFor,
  chapterAt,
  moveChapter,
  showTextForReader,
  markPage,
  sectionsFor,
  moveSection,
} from './chapters.mjs'

const $ = (id) => document.getElementById(id)
const api = window.prompi
let assistant, visuals, production
let mediaList = false
let visualsEnabled = false
let audioOutput = ''
let revision = 0
let displays = { screens: [], target: null }
document.body.classList.toggle('mac', api.mac)
const icon = (name) =>
  '<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#' + name + '"/></svg>'
for (const b of document.querySelectorAll('[data-icon]'))
  b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon))
const modal = $('modal'),
  menu = $('menu'),
  timeline = $('timeline'),
  reader = $('reader')
const preview = createReader(reader)
const scrub = document.querySelector('footer .scrub')
const steps = []
const timestamp = () => performance.timeOrigin + performance.now()
let set = demo(),
  selected = set.songs[0].id
const guideDefaults = {
  showGuide: true,
  highlight: true,
  intensity: 8,
  guideColor: '#64afff',
  arrows: true,
  arrowsOnly: false,
  arrowColor: '#64afff',
  arrowSize: 20,
  border: 'none',
  thickness: 2,
  bandHeight: 100,
}
let prefs = {
  size: 50,
  guide: 33,
  mirror: false,
  flip: false,
  safeArea: 0,
  centered: false,
  midi: false,
  darkPaper: true,
  invertImage: false,
  ...guideDefaults,
}
let bindings = { ...defaults },
  listening,
  midi,
  lastSet
let position = 0,
  playing = false,
  stage = false,
  frame,
  lastTime
let outputId = null,
  black = false,
  sentScript,
  script = {}
let performerMessage = '',
  messageTimer
let autoSave = true,
  toastTimer
const index = () => set.songs.findIndex((s) => s.id === selected)
let fullShow = false,
  show,
  chapters = [],
  currentChapter = -1,
  setPosition = 0,
  showPosition = 0
const active = () => (fullShow ? show : set.songs[index()])
const continuous = () => !fullShow && $('continuous').checked
let entry
const transportEnd = () => entry?.length ?? preview.end
const hasNextEntry = () => !!script.sequence?.[index() + 1]
const pad = (n) => String(n).padStart(2, '0')
const clock = (seconds) => Math.floor(seconds / 60) + ':' + pad(Math.floor(seconds % 60))
const duration = (s) =>
  (60 * (songLength(s) + Number(continuous() && s !== set.songs.at(-1)))) / s.speed
const songJump = setupSongJump({
  context: () => ({
    song: active(),
    activeChapter: chapters[currentChapter],
    line: Number($('seek').value),
  }),
  cue: (line) => {
    jumpTo(line)
    paint()
  },
  reorder: (chapter, from, to) => reorderSection(from, to, chapter, true),
  enableOrdering,
  sectionActions,
  icon,
  clock,
})
songJump.attach($('current'))
const report = (err) => notice(err.message || String(err), 6000)
function notice(text, ms = 2600) {
  $('toast').textContent = text
  $('toast').showPopover()
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => $('toast').hidePopover(), ms)
}

// Send the script only when it changes. Both windows animate from one timestamp.
function syncOutput(withLayout = false) {
  if (outputId === null) return
  const s = active()
  const clock = {
    position: (entry?.start ?? 0) + position,
    steps,
    black,
    rate: playing && s ? s.speed : 0,
    at: performance.timeOrigin + (playing ? lastTime : performance.now()),
  }
  const data = { clock, message: performerMessage }
  if (sentScript !== script) {
    // A page reorder only changes cut positions, not the embedded images.
    if (script.pages && sentScript?.pages === script.pages) data.cuts = script.cuts
    else data.script = script
    sentScript = script
    withLayout = true
  }
  if (withLayout) data.prefs = readerPrefs()
  api.sync(data).catch(report)
}

function readerPrefs() {
  return !entry && active()?.image ? { ...prefs, darkPaper: prefs.invertImage } : prefs
}

function setMessage(text, seconds = 0) {
  clearTimeout(messageTimer)
  performerMessage = text
  $('messageLabel').textContent = text || 'Message'
  $('message').title = text ? 'On screen · ' + text : 'Send a message to the performer'
  $('message').classList.toggle('showing', !!text)
  $('clearMessage').hidden = !text
  $('sendMessage').textContent = text ? 'Replace' : 'Send'
  if (seconds)
    messageTimer = setTimeout(() => {
      setMessage('')
      syncOutput()
    }, seconds * 1000)
}
$('composer').onsubmit = (event) => {
  event.preventDefault()
  const text = $('messageText').value.trim()
  if (!text || black || outputId === null) return
  api.queue?.({ message: text, seconds: Number($('messageDuration').value) })
  setMessage(text, Number($('messageDuration').value))
  $('messageText').value = ''
  $('composer').hidePopover()
  syncOutput()
}
$('clearMessage').onclick = () => {
  api.queue?.({ message: '' })
  setMessage('')
  syncOutput()
}

function showOutputState() {
  const live = outputId !== null
  const state = !live ? 'Local' : black ? 'Blank' : 'Live'
  $('txState').textContent = state
  $('txState').dataset.status = state.toLowerCase()
  $('txCue').disabled = !live || black
  $('txBlackout').disabled = !live
  $('txBlackout').setAttribute('aria-pressed', black)
  $('txBlackout').innerHTML = icon(black ? 'eye' : 'eye-off') + (black ? 'Restore' : 'Blackout')
  $('message').hidden = !live
  $('message').disabled = black
  $('output').classList.toggle('live', live && !black)
  const label = !live ? 'Output' : black ? 'Output Blank' : 'Output Live'
  $('output').innerHTML = icon('monitor') + '<span>' + label + '</span>' + icon('chevron-down')
  $('output').setAttribute('aria-label', label)
  $('blackout').hidden = !live
  $('blackout').title = black ? 'Restore lyrics' : 'Blackout'
  $('blackout').innerHTML =
    icon(black ? 'eye' : 'eye-off') + '<span>' + $('blackout').title + '</span>'
  $('blackout').setAttribute('aria-pressed', black)
  $('stopOutput').hidden = !live
  $('mirror').title = live ? 'Mirror performer output left to right' : 'Mirror left to right'
  $('glassTarget').textContent = live
    ? 'Performer output only. Your preview stays upright.'
    : 'Applies to this preview and Stage Mode.'
}
function chooseOutput(id) {
  $('screens').hidePopover()
  api.output(id).catch(report)
}
$('stopOutput').onclick = () => chooseOutput(null)
$('txBlackout').onclick = () => $('blackout').click()
$('blackout').onclick = () => {
  black = !black
  api.queue?.({ black })
  if (black) setMessage('')
  showOutputState()
  syncOutput()
}
for (const [panel, anchor] of [
  ['screens', 'output'],
  ['composer', 'message'],
]) {
  $(panel).addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return
    const trigger = e.source || $(anchor)
    const r = trigger.getBoundingClientRect()
    const sidebar = $('broadcast').contains(trigger)
    const top = sidebar ? Math.max(10, Math.min(r.top, innerHeight - 350)) : r.bottom + 9
    Object.assign($(panel).style, {
      top: top + 'px',
      maxHeight: innerHeight - top - 12 + 'px',
      left: sidebar ? $('broadcast').getBoundingClientRect().right + 10 + 'px' : 'auto',
      right: sidebar ? 'auto' : Math.max(12, innerWidth - r.right - 32) + 'px',
    })
    if (panel === 'screens') api.displays().catch(report)
  })
}
api.onOutput(({ screens, target, message, audience = {} }) => {
  displays = { screens, target }
  visuals?.outputs({ screens, target, audience, message })
  if (message) notice(message, 6000)
  const changed = outputId !== target
  if (changed) {
    outputId = target
    black = false
    sentScript = undefined
    $('composer').hidePopover()
    $('messageText').value = ''
    setMessage('')
    layout()
  }
  showOutputState()
  const display = screens.find((d) => d.id === target)
  $('txName').textContent = display?.name || 'Choose display'
  $('txInfo').textContent = display
    ? display.bounds.width + ' × ' + display.bounds.height + ' · Change'
    : screens.some((d) => !d.operator)
      ? 'Start clean output'
      : 'Connect an extended display'
  $('outputHelp').textContent = screens.some((d) => !d.operator)
    ? 'Choose the screen for the script, reading guide and performer messages.'
    : 'Connect a second display and extend your desktop. Duplicated screens show the operator controls.'
  $('displayList').replaceChildren()
  for (const { name, bounds, id, operator } of screens) {
    const b = document.createElement('button')
    const caption = document.createElement('small')
    b.textContent = name
    caption.textContent =
      bounds.width +
      ' × ' +
      bounds.height +
      (operator ? ' · Operator' : id === target ? ' · Performer' :
        Object.values(audience).includes(id) ? ' · Visuals' : ' · Start output')
    b.append(caption)
    b.disabled = operator || id === target || Object.values(audience).includes(id)
    b.setAttribute('aria-pressed', id === target)
    b.onclick = () => chooseOutput(id)
    $('displayList').append(b)
  }
})
async function storeSession() {
  if (!autoSave) throw Error('Autosave unavailable. Export your work to keep it.')
  await api.store(
    JSON.stringify({
      set,
      index: index(),
      prefs,
      editorLayout: editor.layout,
      mediaList,
      visualsEnabled,
      audioOutput,
      production,
      bindings,
      fullShow,
      show: show && showFile(show),
    }),
  )
}
function saveLocal() {
  if (api.tablet) return
  storeSession().catch((err) => notice('Autosave failed. Export your work. ' + err.message, 7000))
}
function documents() {
  return { set, show: show ? showFile(show) : null }
}
function save() {
  revision++
  api.queue?.({ documents: documents(), index: index(), fullShow })
  saveLocal()
}
function savePreferences() {
  api.queue?.({ prefs })
  saveLocal()
}
function list() {
  const single = fullShow && chapters.length < 2
  $('upcoming').hidden = single
  for (const id of ['prev', 'next', 'stagePrev', 'stageNext']) {
    $(id).hidden = single
    $(id).title =
      (id.toLowerCase().endsWith('prev') ? 'Previous ' : 'Next ') + (fullShow ? 'chapter' : 'song')
  }
  if (fullShow) return
  updateBanner()
  $('title').textContent = set.title
  $('count').textContent =
    set.songs.length +
    (set.songs.length === 1 ? ' song' : ' songs') +
    '   ·   ' +
    clock(set.songs.reduce((t, s) => t + duration(s), 0))
  timeline.replaceChildren()
  $('ruler').replaceChildren()
  let start = 0
  const selectedIndex = index()
  set.songs.forEach((s, i) => {
    const el = document.createElement('div')
    const current = s.id === selected
    const segment = document.createElement('button')
    segment.style.flexGrow = duration(s)
    segment.className = current ? 'now' : i < selectedIndex ? 'past' : ''
    segment.title = clock(start) + ' · ' + s.title
    segment.onclick = () => {
      if (!current) select(s.id)
    }
    $('ruler').append(segment)
    start += duration(s)
    el.className = 'track' + (current ? ' active' : '')
    el.draggable = true
    el.dataset.id = s.id
    el.innerHTML =
      icon('grip-vertical') +
      '<button class="pick"><span class="num"></span><span class="trackname"></span><span class="duration"></span></button><button class="more" title="Song options">' +
      icon('ellipsis') +
      '</button>'
    el.querySelector('.num').innerHTML = current ? icon('audio-lines') : pad(i + 1)
    el.querySelector('.trackname').textContent = s.title
    el.querySelector('.duration').textContent = clock(duration(s))
    el.querySelector('.pick').title = s.title
    if (current) songJump.attach(el.querySelector('.pick'))
    el.querySelector('.pick').onclick = () => {
      if (!current) select(s.id)
    }
    el.querySelector('.more').onclick = (e) => songMenu(e.currentTarget, s, i)
    el.oncontextmenu = (e) => {
      e.preventDefault()
      songMenu(el, s, i)
    }
    timeline.append(el)
  })
  const i = index()
  $('following').textContent = set.songs[i + 1]?.title || (i < 0 ? '—' : 'End of set')
  for (const id of ['prev', 'stagePrev']) $(id).disabled = i <= 0
  for (const id of ['next', 'stageNext']) $(id).disabled = i < 0 || i >= set.songs.length - 1
}
function setChanged() {
  if (continuous()) render(true)
  else list()
  save()
}
function reorder(id, target) {
  if (move(set.songs, id, target)) setChanged()
}
function enableOrdering(timeline, moveRow, selector = '.track', scroller = timeline) {
  const dragType = 'application/x-prompi-' + timeline.id.toLowerCase()
  let dragged, dragRows
  // A draft lists both songs and sections. Only peers can trade places.
  function peers(row) {
    return [...timeline.children].filter(
      (el) => el.matches(selector) && el.dataset.group === row.dataset.group,
    )
  }
  function clearMark() {
    timeline
      .querySelectorAll('.before,.after')
      .forEach((el) => el.classList.remove('before', 'after'))
  }
  function dropAt(e, rows, source = dragged) {
    const target = e.target.closest(selector)
    if (
      source.dataset.group &&
      source.dataset.group !== 'songs' &&
      target &&
      target.dataset.group !== source.dataset.group
    )
      return -1
    // The outline can have thousands of markers. Only measure nearby rows.
    let low = 0,
      high = rows.length
    while (low < high) {
      const mid = Math.floor((low + high) / 2)
      const rect = rows[mid].getBoundingClientRect()
      if (e.clientY < rect.top + rect.height / 2) high = mid
      else low = mid + 1
    }
    if (rows[low]) rows[low].classList.add('before')
    else rows.at(-1)?.classList.add('after')
    return low
  }
  timeline.onkeydown = (e) => {
    if (!e.altKey || !['ArrowDown', 'ArrowUp'].includes(e.code)) return
    const row = e.target.closest(selector)
    if (!row) return
    const rows = peers(row)
    const from = rows.indexOf(row)
    const to = from + (e.code === 'ArrowDown' ? 1 : -1)
    if (from < 0 || !rows[to]) return
    e.preventDefault()
    moveRow(from, to, rows)
    const moved = peers(row)[to]
    if (moved) (moved.querySelector('.pick,.jumpSection') || moved).focus()
  }
  // Start a touch drag only on the grip. The rest of each row still scrolls the list.
  if (api.tablet) {
    let touch
    timeline.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !e.isPrimary || !e.target.closest('svg:first-child')) return
      const row = e.target.closest(selector)
      if (!row || !timeline.contains(row)) return
      const rows = peers(row)
      if (!rows.includes(row)) return
      touch = { id: e.pointerId, row, rows, y: e.clientY }
      timeline.setPointerCapture(e.pointerId)
      e.preventDefault()
    })
    timeline.addEventListener('pointermove', (e) => {
      if (touch?.id !== e.pointerId || Math.abs(e.clientY - touch.y) < 5) return
      clearMark()
      const rect = scroller.getBoundingClientRect()
      if (e.clientY < rect.top + 30) scroller.scrollTop -= 12
      if (e.clientY > rect.bottom - 30) scroller.scrollTop += 12
      touch.spot = dropAt(
        { target: document.elementFromPoint(e.clientX, e.clientY) || timeline, clientY: e.clientY },
        touch.rows,
        touch.row,
      )
    })
    timeline.addEventListener('pointerup', (e) => {
      if (touch?.id !== e.pointerId) return
      const { row, rows, spot } = touch
      touch = null
      clearMark()
      const from = rows.indexOf(row)
      if (row.isConnected && spot >= 0) moveRow(from, spot - Number(from < spot), rows)
    })
    timeline.addEventListener('lostpointercapture', () => {
      touch = null
      clearMark()
    })
  }
  timeline.ondragstart = (e) => {
    dragged = e.target.closest(selector)
    if (!dragged) return
    dragRows = peers(dragged)
    const from = dragRows.indexOf(dragged)
    e.dataTransfer.setData(dragType, String(from))
    e.dataTransfer.effectAllowed = 'move'
  }
  timeline.ondragover = (e) => {
    if (!dragged?.isConnected || !e.dataTransfer.types.includes(dragType)) return
    e.preventDefault()
    clearMark()
    const rect = scroller.getBoundingClientRect()
    if (e.clientY < rect.top + 32) scroller.scrollTop -= 18
    if (e.clientY > rect.bottom - 32) scroller.scrollTop += 18
    e.dataTransfer.dropEffect = dropAt(e, dragRows) < 0 ? 'none' : 'move'
  }
  timeline.ondragleave = clearMark
  timeline.ondragend = () => {
    dragged = dragRows = null
    clearMark()
  }
  timeline.ondrop = (e) => {
    const id = e.dataTransfer.getData(dragType)
    if (!id || !dragged?.isConnected) return
    e.stopPropagation()
    e.preventDefault()
    const rows = dragRows
    const spot = dropAt(e, rows)
    clearMark()
    const from = Number(id)
    if (spot < 0 || rows[from] !== dragged) return
    dragged = dragRows = null
    moveRow(from, spot - Number(from < spot), rows)
  }
}
enableOrdering(timeline, (from, to) => reorder(set.songs[from].id, to))
$('continuous').onchange = () => {
  api.queue?.({ continuous: $('continuous').checked })
  render()
}

function select(id, edited = false) {
  play(false)
  selected = id
  jumpTo(0)
  render()
  if (stage && active()) notice(active().title + ' · Paused', 1800)
  if (edited) save()
  else {
    api.queue?.({ index: index(), fullShow })
    saveLocal()
  }
}
function render(keepJump = false) {
  if (!keepJump) songJump.close()
  chapters = fullShow ? chaptersFor(show) : []
  currentChapter = -1
  list()
  timeline.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  const s = active()
  $('current').textContent = s?.title || (fullShow ? 'Full Show' : 'No song selected')
  $('current').disabled = !s
  $('edit').title = fullShow ? 'Edit show in the whole window' : 'Edit song'
  $('sections').disabled = !s
  if (!s) sectionPanel.hidePopover()
  sectionChapter = null
  $('seek').setAttribute('aria-label', fullShow ? 'Show position' : 'Song position')
  $('empty').querySelector('h2').textContent = fullShow
    ? 'One script for the whole show'
    : 'Add your first song'
  $('empty').querySelector('p').textContent = fullShow
    ? 'Drop one text file, PDF or image here, or write in the sidebar.'
    : 'Drop PDFs, images or text files here or start writing.'
  $('first').innerHTML = fullShow ? icon('folder-open') + 'Open file' : icon('plus') + 'New song'
  updateEditor()
  $('empty').hidden = !!s
  for (const id of ['toggle', 'stage', 'seek', 'speed', 'slower', 'faster', 'up', 'down'])
    $(id).disabled = !s
  $('edit').disabled = !s && !fullShow
  if (continuous() && s) {
    script = { sequence: continuousSet(set.songs) }
  } else if (inPageView(s)) {
    script = { pages: s.pages, cuts: s.pageChapters }
  } else {
    script = {
      text: fullShow && s ? showTextForReader(s.text) : s?.text,
      titles: chapters.filter((c) => c.marked).map((c) => [c.start, c.title]),
    }
  }
  entry = script.sequence?.[index()]
  preview.script(script)
  songControls(s)
  renderChapters()
  layout()
  // Full Show refreshes on its new chapter object during layout.
  if (keepJump && !fullShow) songJump.refresh()
  playButtons()
}
function songControls(s) {
  $('pdfView').hidden = !s?.pages
  $('pdfView').textContent = inPageView(s) ? (s.image ? 'Image ▾' : 'PDF ▾') : 'Text ▾'
  $('pdfView').title = 'Choose original view or editable text'
  $('markers').replaceChildren()
  const rows = inPageView(s) || !s ? [] : lines(entry ? s.text : script.text)
  for (let i = 1; i < rows.length; i++) {
    if (!/^\[.+\]$/.test(rows[i].trim())) continue
    const mark = document.createElement('i')
    mark.style.left = (i / (entry?.length ?? rows.length)) * 100 + '%'
    $('markers').append(mark)
  }
  updateRate()
}
function layout() {
  const view = readerPrefs()
  const dashboard = visuals?.dashboard
  const operator = api.tablet || outputId !== null || dashboard
  const size = dashboard
    ? Math.min(view.size, clamp(Math.round(reader.clientWidth / 19), 16, 40))
    : api.tablet
      ? Math.min(view.size, Math.max(22, Math.round(reader.clientWidth / 16)))
      : view.size
  const arrowSize = dashboard ? Math.min(view.arrowSize, size * 0.6) : view.arrowSize
  preview.layout(operator ? { ...view, size, arrowSize, mirror: false, flip: false, safeArea: 0 } : view)
  updateGlass()
  $('seek').max = transportEnd()
  paint(false)
  syncOutput(true)
}
// Keep the strip in place. Only the transport, controls and song-local
// coordinates change when the first line of the next song reaches the guide.
function advanceSet() {
  let i = index()
  while (position >= entry.length && script.sequence[i + 1]) {
    const seconds = ((position - entry.length) * 60) / set.songs[i].speed
    entry = script.sequence[++i]
    position = (seconds * set.songs[i].speed) / 60
  }
  const song = set.songs[i]
  selected = song.id
  sectionChapter = null
  list()
  if (!timeline.matches(':hover, :focus-within'))
    timeline.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  $('current').textContent = song.title
  songControls(song)
  $('seek').max = entry.length
  songJump.refresh(position)
}
function paint(send = true) {
  // A drag at the end of the song-local slider must not scrub through the whole set.
  if (entry && position >= entry.length && hasNextEntry() && !$('seek').matches(':active')) {
    advanceSet()
    send = true
  }
  const end = transportEnd()
  position = clamp(position, 0, end)
  const now = timestamp()
  while (steps.length && now >= steps[0].at + stepDuration) steps.shift()
  const start = entry?.start ?? 0
  const line = Math.max(0, preview.paint(start + displayedLine(position, steps, now)) - start)
  if (fullShow) trackChapter(line)
  songJump.track(line)
  if (sectionPanel.matches(':popover-open')) trackSection(line)
  $('seek').value = line
  $('seek').style.setProperty('--done', (end ? (line / end) * 100 : 0) + '%')
  const time = clock((line * 60) / (active()?.speed || 1))
  if ($('elapsed').textContent !== time) $('elapsed').textContent = time
  if (playing && position === end && !hasNextEntry()) play(false, false)
  else if (send) syncOutput()
}
function jumpTo(line) {
  api.queue?.({ position: line })
  steps.length = 0
  position = line
}
function stepLine(direction) {
  const target = clamp(position + direction, 0, transportEnd())
  if (target === position) return
  steps.push({ at: timestamp(), delta: target - position })
  position = target
  api.queue?.({ position })
  paint()
  scheduleFrame()
}
function updateRate() {
  const s = active()
  $('speed').innerHTML =
    (s?.speed || 0) + (inPageView(s) ? '<small> steps/min</small>' : '<small> lines/min</small>')
  $('total').textContent = clock(s ? duration(s) : 0)
}
function scheduleFrame() {
  if (frame == null && (playing || steps.length)) frame = requestAnimationFrame(tick)
}
function tick(now) {
  frame = null
  if (playing) {
    position += (Math.max(0, now - lastTime) * active().speed) / 60000
    lastTime = now
  }
  paint(false)
  scheduleFrame()
}
function playButtons() {
  for (const id of ['toggle', 'stagePlay']) {
    $(id).innerHTML = icon(playing ? 'pause' : 'play')
    $(id).title = playing ? 'Pause' : 'Play'
  }
}
function play(on, notify = true) {
  playing = on && !!active()
  if (notify) api.queue?.({ playing })
  if (playing) {
    $('toast').hidePopover()
    if (position >= transportEnd() && !steps.length && !hasNextEntry()) position = 0
    lastTime = performance.now()
    scheduleFrame()
  }
  playButtons()
  syncOutput()
  api.awake(stage || playing)
}
function changeRate(value, persist = true) {
  active().speed = clamp(value, 4, 90)
  updateRate()
  list()
  if (fullShow) {
    for (const [i, c] of chapters.entries())
      chapterRows[i].querySelector('.duration').textContent = clock((c.length * 60) / show.speed)
  }
  if (fullShow) updatePartTimes()
  paint()
  if (persist) {
    api.queue?.({ speed: active().speed })
    saveLocal()
  }
}
function run(action) {
  if (!active()) return
  if (fullShow && (action === 'prev' || action === 'next')) {
    cueChapter(currentChapter + (action === 'prev' ? -1 : 1))
    return
  }
  const i = index()
  switch (action) {
    case 'toggle':
      play(!playing)
      break
    case 'prev':
      if (i > 0) select(set.songs[i - 1].id)
      break
    case 'next':
      if (set.songs[i + 1]) select(set.songs[i + 1].id)
      break
    case 'down':
      stepLine(1)
      break
    case 'up':
      stepLine(-1)
      break
    case 'home':
      play(false)
      jumpTo(0)
      paint()
      break
    case 'faster':
    case 'slower':
      changeRate(active().speed + (action === 'faster' ? 1 : -1))
      if (stage) notice($('speed').textContent, 900)
      break
    case 'stage':
      setStage(!stage)
      break
  }
}
for (const id of ['prev', 'toggle', 'next', 'stage', 'slower', 'faster', 'up', 'down'])
  $(id).onclick = () => run(id)
$('stagePrev').onclick = () => run('prev')
$('stageNext').onclick = () => run('next')
$('stagePlay').onclick = () => run('toggle')
$('seek').oninput = (e) => {
  jumpTo(Number(e.target.value))
  paint()
}
$('seek').onchange = () => {
  if (entry && position >= entry.length) paint()
}
reader.onclick = () => run('toggle')
reader.onwheel = (e) => {
  e.preventDefault()
  if (inPageView(active())) {
    stepLine(e.deltaY / 100)
    return
  }
  jumpTo(displayedLine(position, steps, timestamp()) + e.deltaY / (prefs.size * 2))
  paint()
}
function workspace(tv) {
  document.body.classList.remove('collapsed')
  document.body.classList.toggle('fullShow', fullShow && !tv)
  $('setPanel').hidden = tv || fullShow
  $('showPanel').hidden = tv || !fullShow
  $('scripts').multiple = !fullShow
  $('broadcast').hidden = !tv
  $('setTab').setAttribute('aria-pressed', !tv && !fullShow)
  $('showTab').setAttribute('aria-pressed', !tv && fullShow)
  $('tvTab').setAttribute('aria-pressed', tv)
  $('orientation').setAttribute('aria-expanded', tv)
  if (tv) api.displays().catch(report)
  else if (!fullShow) timeline.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
}
function switchScript(toShow) {
  if (fullShow === toShow) return workspace(false)
  play(false)
  if (fullShow) showPosition = position
  else setPosition = position
  fullShow = toShow
  jumpTo(fullShow ? showPosition : setPosition)
  api.queue?.({ fullShow, index: index() })
  workspace(false)
  render()
  saveLocal()
}
$('setTab').onclick = () => switchScript(false)
$('showTab').onclick = () => switchScript(true)
$('tvTab').onclick = () => workspace(true)
$('orientation').onclick = () => {
  workspace($('broadcast').hidden || document.body.classList.contains('collapsed'))
  if (!$('broadcast').hidden) $('glass').scrollIntoView({ block: 'nearest' })
}
$('collapse').onclick = () => {
  const collapsed = document.body.classList.toggle('collapsed')
  $('orientation').setAttribute('aria-expanded', !collapsed && !$('broadcast').hidden)
}
const orientations = [
  { name: 'Normal', mirror: false, flip: false },
  { name: 'Mirror horizontally', mirror: true, flip: false },
  { name: 'Flip vertically', mirror: false, flip: true },
  { name: 'Rotate 180°', mirror: true, flip: true },
]
for (const option of orientations) {
  const b = document.createElement('button')
  const sample = document.createElement('span')
  sample.setAttribute('aria-hidden', 'true')
  sample.textContent = 'Cue 1'
  sample.style.transform = orientationTransform(option)
  b.append(sample, option.name)
  b.onclick = () => setOrientation(option)
  $('orientations').append(b)
}
function updateGlass() {
  const selectedMode = Number(prefs.mirror) + 2 * Number(prefs.flip)
  $('mirror').setAttribute('aria-pressed', prefs.mirror)
  $('orientation').classList.toggle('adjusted', !!(selectedMode || prefs.safeArea))
  $('orientation').title =
    'Prompter display · ' + orientations[selectedMode].name + ' · Safe area ' + prefs.safeArea + '%'
  Array.from($('orientations').children).forEach((b, i) =>
    b.setAttribute('aria-pressed', i === selectedMode),
  )
  $('safeArea').value = prefs.safeArea
  $('safePercent').textContent = prefs.safeArea + '%'
  fillSlider($('safeArea'))
  $('txHeight').value = prefs.guide
  $('txPercent').textContent = prefs.guide + '%'
  fillSlider($('txHeight'))
  $('txGuide').checked = prefs.showGuide
  $('txCenter').checked = prefs.centered
  $('txCenter').disabled = inPageView(active())
}
function setOrientation({ mirror, flip }, safeArea = prefs.safeArea) {
  Object.assign(prefs, { mirror, flip, safeArea })
  layout()
  savePreferences()
}
$('mirror').onclick = () => setOrientation({ mirror: !prefs.mirror, flip: prefs.flip })
$('resetGlass').onclick = () => setOrientation(orientations[0], 0)
$('safeArea').oninput = (e) => {
  prefs.safeArea = e.target.valueAsNumber
  layout()
}
$('safeArea').onchange = savePreferences
$('txHeight').oninput = (e) => {
  prefs.guide = e.target.valueAsNumber
  layout()
}
$('txHeight').onchange = savePreferences
for (const [id, key] of [
  ['txGuide', 'showGuide'],
  ['txCenter', 'centered'],
]) {
  $(id).onchange = (e) => {
    prefs[key] = e.target.checked
    layout()
    savePreferences()
  }
}
let hideTimer
function showBar() {
  if (!stage) return
  document.body.classList.add('moving')
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    document.body.classList.remove('moving')
    if ($('stagebar').contains(document.activeElement)) document.activeElement.blur()
  }, 1900)
}
function setStage(on, notify = true) {
  if (on) visuals?.close()
  if (on) assistant?.close()
  songJump.close()
  sectionPanel.hidePopover()
  stage = on
  document.body.classList.toggle('stage', stage)
  document.body.classList.remove('moving')
  if (notify) api.stage(on)
  api.awake(stage || playing)
  if (on) showBar()
  else document.activeElement.blur()
  layout()
}
document.addEventListener('mousemove', showBar)
$('exit').onclick = () => setStage(false)
api.onLeave(() => {
  if (stage) setStage(false, false)
})
new ResizeObserver(layout).observe(reader)
document.fonts.ready.then(layout)

function pop(anchor, html) {
  menu.innerHTML = html
  menu.showPopover()
  const r = anchor.getBoundingClientRect()
  menu.style.left = clamp(r.right - menu.offsetWidth, 8, innerWidth - menu.offsetWidth - 8) + 'px'
  menu.style.top =
    (r.bottom + menu.offsetHeight < innerHeight - 10
      ? r.bottom + 6
      : Math.max(6, r.top - menu.offsetHeight - 6)) + 'px'
}
function choices(anchor, rows, target = menu) {
  target.replaceChildren()
  for (const [glyph, name, callback, disabled] of rows) {
    const b = document.createElement('button')
    b.innerHTML = icon(glyph) + name
    if (glyph === 'trash-2') b.className = 'danger'
    b.disabled = !!disabled
    b.onclick = () => {
      target.hidePopover()
      callback()
    }
    target.append(b)
  }
  target.showPopover()
  // Position using the populated menu dimensions.
  const r = anchor.getBoundingClientRect()
  target.style.top = clamp(r.bottom + 4, 8, innerHeight - target.offsetHeight - 8) + 'px'
  target.style.left = clamp(r.right - target.offsetWidth, 8, innerWidth - target.offsetWidth - 8) + 'px'
}
const settings = $('preferences')
function settingsPage(id) {
  listening = null
  for (const item of $('settingsNav').children)
    item.setAttribute('aria-pressed', item.dataset.page === id)
  for (const page of $('settingsPages').children) page.hidden = page.id !== id
  $('settingsPages').scrollTop = 0
  $('readingSettings').replaceChildren()
  $('keySettings').replaceChildren()
  if (id === 'readingSettings') appearance($('readingSettings'))
  if (id === 'keySettings') bindingSettings($('keySettings'))
  if (id === 'displaySettings') {
    $('displayChoices').append($('outputHelp'), $('displayList'), $('stopOutput'))
    $('displaySettings').append($('glass'), $('sightline'))
    updateGlass()
    api.displays().catch(report)
  }
}
for (const tab of $('settingsNav').children) tab.onclick = () => settingsPage(tab.dataset.page)
const updateButton = $('updateAction')
let nextAction = 'check',
  updating = false
let updateMessage = 'Check for a newer stable version of Prompi.'
$('updateStatus').textContent = updateMessage
$('settings').onclick = async () => {
  assistant?.close()
  menu.hidePopover()
  menu.replaceChildren()
  $('fields').replaceChildren()
  settingsPage('generalSettings')
  settings.showModal()
  $('installedVersion').textContent = 'Prompi ' + (await api.version())
}
settings.oncancel = (e) => {
  if (updating && nextAction === 'install') e.preventDefault()
}
settings.onclose = () => {
  $('screens').append($('outputHelp'), $('displayList'), $('stopOutput'))
  $('broadcast').append($('glass'), $('sightline'))
  settingsPage('generalSettings')
  if (!updating) $('updateStatus').textContent = updateMessage
}
$('settingsClose').onclick = () => settings.close()
api.onUpdateProgress((percent) => {
  $('updateProgress').value = percent
  $('updateStatus').textContent = 'Downloading from GitHub · ' + percent + '%'
})
$('updateCancel').onclick = () => {
  $('updateCancel').disabled = true
  api.update('cancel').catch(report)
}
function offerUpdate(action, label, message) {
  nextAction = action
  updateMessage = message
  updateButton.textContent = label
  $('updateStatus').textContent = message
}
updateButton.onclick = async () => {
  if (updating) return
  if (outputId !== null || stage || playing) {
    $('updateStatus').textContent = 'Stop playback and presenter output before updating.'
    return
  }
  if (visuals?.active) {
    $('updateStatus').textContent = 'Stop stage playback and disconnect visual outputs before updating.'
    return
  }
  updating = true
  updateButton.disabled = true
  $('settingsClose').disabled = nextAction === 'install'
  $('updateCancel').hidden = $('updateProgress').hidden = nextAction !== 'download'
  $('updateCancel').disabled = false
  $('updateProgress').value = 0
  $('updateStatus').textContent = {
    check: 'Checking GitHub Releases…',
    download: 'Starting download…',
    install: 'Saving your set and verifying the installer…',
  }[nextAction]
  try {
    if (nextAction === 'install') await storeSession()
    const result = await api.update(nextAction)
    switch (result.status) {
      case 'empty':
        offerUpdate('check', 'Check again', 'No stable releases have been published on GitHub yet.')
        break
      case 'current':
        offerUpdate('check', 'Check again', 'Prompi is up to date.')
        break
      case 'available': {
        const details = result.canInstall
          ? 'You choose when to install and restart.'
          : api.mac
            ? 'After verification, replace Prompi in Applications using the ZIP in Finder.'
            : 'After verification, open the installer from Downloads.'
        offerUpdate(
          'download',
          'Download · ' + Math.ceil(result.size / 1e6) + ' MB',
          'Prompi ' + result.version + ' is available. ' + details,
        )
        break
      }
      case 'ready':
        offerUpdate(
          'install',
          'Install and restart',
          'Download verified against GitHub. This unsigned installer will close Prompi, keep your settings and reopen the app.',
        )
        break
      case 'saved':
        offerUpdate(
          'check',
          'Check again',
          api.mac
            ? 'Verified ZIP saved in Downloads. Quit Prompi, unzip the app and replace your copy in Applications.'
            : 'Verified installer saved in Downloads. Open it to install Prompi.',
        )
        break
      case 'cancelled':
        offerUpdate('check', 'Check again', 'Download cancelled.')
        break
      case 'installing':
        $('updateStatus').textContent = 'Starting the installer…'
        break
    }
  } catch (error) {
    offerUpdate(
      'check',
      'Retry check',
      error.message.replace(/^Error invoking remote method .*?: Error: /, ''),
    )
  } finally {
    updating = updateButton.disabled = $('settingsClose').disabled = false
    $('updateCancel').hidden = $('updateProgress').hidden = true
  }
}
function popup(heading, fields, confirm, submit, keepPlaying = false) {
  if (!keepPlaying) play(false)
  $('heading').textContent = heading
  $('fields').innerHTML = fields
  $('confirm').textContent = confirm
  $('form').onsubmit = (e) => {
    e.preventDefault()
    if (submit?.() !== false) modal.close()
  }
  modal.showModal()
}
$('close').onclick = () => modal.close()
modal.onclose = () => {
  listening = null
}

// Resolve Play next at click time as playback can advance with the list open.
function sectionActions(row, parts, i, current, movePart) {
  for (const [glyph, title, target] of [
    ['corner-down-right', 'Play next', () => current() + Number(i > current())],
    ['arrow-up', 'Move up', () => i - 1],
    ['arrow-down', 'Move down', () => i + 1],
  ]) {
    const button = document.createElement('button')
    button.className = 'sectionAction'
    button.innerHTML = icon(glyph)
    button.title = title
    button.setAttribute('aria-label', title + ' · ' + parts[i].title)
    button.disabled = !parts[target()]
    button.onclick = () => movePart(i, target())
    row.append(button)
  }
}

const sectionPanel = $('sectionPanel')
const sectionList = $('sectionList')
let sectionChapter, sections, currentSection

function trackSection(line) {
  const s = active()
  if (!s) return
  const chapter = fullShow ? chapters[currentChapter] : null
  if (!sectionChapter || (fullShow && sectionChapter !== chapter)) {
    sectionChapter = chapter ?? songChapter(s)
    sections = sectionsFor(s, sectionChapter)
    $('sectionSong').textContent = sectionChapter.title
    currentSection = -2
    sectionList.replaceChildren()
    for (const [i, part] of sections.entries()) {
      const row = document.createElement('div')
      row.className = 'track'
      row.draggable = true
      row.innerHTML =
        icon('grip-vertical') +
        '<button class="pick"><span class="num"></span><span class="trackname"></span></button>'
      row.querySelector('.num').textContent = pad(i + 1)
      row.querySelector('.trackname').textContent = part.title
      const pick = row.querySelector('.pick')
      pick.title = 'Cue ' + part.title
      pick.onclick = () => {
        jumpTo(part.start)
        paint()
      }
      sectionActions(row, sections, i, () => currentSection, reorderSection)
      sectionList.append(row)
    }
  }
  const index = chapterAt(sections, line)
  if (currentSection === index) return
  currentSection = index
  for (const [i, row] of [...sectionList.children].entries()) {
    row.classList.toggle('active', i === index)
    row.querySelector('[title="Play next"]').disabled = i === index || i === index + 1
  }
  if (!sectionList.matches(':hover, :focus-within'))
    sectionList.children[index]?.scrollIntoView({ block: 'nearest' })
}
sectionPanel.addEventListener('beforetoggle', (event) => {
  if (event.newState !== 'open') return
  sectionChapter = null
  trackSection(Number($('seek').value))
})
sectionPanel.ontoggle = () => {
  if (sectionPanel.matches(':popover-open'))
    sectionList.children[currentSection]?.scrollIntoView({ block: 'nearest' })
  else sectionList.replaceChildren()
}
function pendingDraft() {
  if (!fullShow || $('revertShow').disabled) return false
  notice('Apply or revert the draft before changing sections.')
  return true
}
function commitSections(next, keepJump = false) {
  jumpTo(next)
  if (fullShow) resetEditor()
  render(keepJump)
  save()
}
function reorderSection(from, to, chapter = sectionChapter, keepJump = false) {
  if (from === to || pendingDraft()) return
  commitSections(moveSection(active(), chapter, from, to, position), keepJump)
}
enableOrdering(sectionList, (from, to) => reorderSection(from, to))
$('markSection').onclick = () => {
  if (pendingDraft()) return
  const s = active()
  const mark = Number($('seek').value)
  const chapter = sectionChapter
  sectionPanel.hidePopover()
  if (mark >= songLength(s)) return notice('Move the guide before the end to mark a section.')
  popup(
    'Mark section',
    '<label>Section name<input id="sectionName" placeholder="Verse 1, Chorus, Bridge…" required pattern=".*\\S.*" autofocus></label><p>Marks the reading line from when you opened this dialog.</p>',
    'Apply live',
    () => {
      const name = $('sectionName').value.trim()
      if (inPageView(s)) {
        if (!markPage(s, mark, 'section', name)) return notice('Choose a point inside the section.')
        commitSections(position)
      } else {
        const rows = lines(s.text)
        const at = Math.max(chapter.start + Number(!!chapter.marked), Math.floor(mark))
        const replace = /^\[.+\]$/.test(rows[at]?.trim())
        rows.splice(at, Number(replace), '[' + name + ']')
        s.text = rows.join('\n')
        commitSections(!replace && position >= at ? position + 1 : position)
      }
      requestAnimationFrame(() => sectionPanel.showPopover())
    },
    true,
  )
}

// Keep the draft private until the operator sends a complete change to the stage.
const showText = $('showText')
const showTitle = $('showTitle')
const appliedText = () => (show?.text ?? '').replace(/\r\n?/g, '\n')
const chapterList = $('chapters')
const chapterRows = []
const liveParts = $('liveParts')
const draftSections = $('draftSections')
const editor = setupEditor(enableOrdering, icon, saveLocal)
let liveSections = [],
  liveIndex = -1

function updatePartTimes() {
  const chapter = chapters[currentChapter]
  if (!chapter) return
  for (const [i, part] of liveSections.entries()) {
    liveParts.children[i].querySelector('time').textContent = clock(
      ((part.start - chapter.start) * 60) / show.speed,
    )
  }
}
function moveLivePart(from, to) {
  reorderSection(from, to, chapters[currentChapter])
}
enableOrdering(liveParts, moveLivePart, '.jumpPart', chapterList)
function renderLiveParts(row, chapter) {
  liveParts.replaceChildren()
  liveIndex = -1
  liveSections = sectionsFor(show, chapter)
  // A single automatic "Opening" duplicates the song itself.
  if (liveSections.length === 1 && !liveSections[0].marked && !liveSections[0].cut?.section)
    liveSections = []
  row.after(liveParts, draftSections)
  for (const [i, part] of liveSections.entries()) {
    const item = document.createElement('div')
    item.className = 'jumpPart jumpHead'
    if (liveSections.length > 1) {
      item.draggable = true
      item.innerHTML = icon('grip-vertical')
    }
    const pick = document.createElement('button')
    pick.className = 'jumpSection'
    const label = document.createElement('span')
    label.textContent = part.title
    pick.append(label, document.createElement('time'))
    pick.title = 'Cue ' + part.title
    pick.onclick = () => {
      jumpTo(part.start)
      paint()
    }
    item.append(pick)
    if (liveSections.length > 1)
      sectionActions(item, liveSections, i, () => liveIndex, moveLivePart)
    liveParts.append(item)
  }
  updatePartTimes()
}
function followPart(line) {
  const index = chapterAt(liveSections, line)
  if (liveIndex === index) return
  liveParts.children[liveIndex]?.querySelector('.jumpSection').removeAttribute('aria-current')
  liveIndex = index
  const row = liveParts.children[index]
  row?.querySelector('.jumpSection').setAttribute('aria-current', 'true')
  liveParts.querySelectorAll('[title="Play next"]').forEach((button, i) => {
    button.disabled = i === index || i === index + 1
  })
  if (!chapterList.matches(':hover,:focus-within')) row?.scrollIntoView({ block: 'nearest' })
}
function trackChapter(line) {
  const i = chapterAt(chapters, line)
  if (i === currentChapter) return followPart(line)
  const previous = chapterRows[currentChapter]
  if (previous) {
    previous.classList.remove('active')
    const pick = previous.querySelector('.pick')
    songJump.attach(pick, false)
    pick.title = 'Cue ' + chapters[currentChapter].title
  }
  currentChapter = i
  const row = chapterRows[i]
  if (!row) return
  row.classList.add('active')
  songJump.attach(row.querySelector('.pick'))
  $('current').textContent = chapters[i].title
  renderLiveParts(row, chapters[i])
  if (!chapterList.matches(':hover, :focus-within')) row.scrollIntoView({ block: 'nearest' })
  followPart(line)
  $('following').textContent = chapters[i + 1]?.title ?? 'End of show'
  for (const id of ['prev', 'stagePrev']) $(id).disabled = !i
  for (const id of ['next', 'stageNext']) $(id).disabled = i === chapters.length - 1
}
function cueChapter(i) {
  if (!chapters[i]) return
  jumpTo(chapters[i].start)
  paint()
}
function renderChapters() {
  $('chapterCount').textContent = chapters.length
  chapterList.replaceChildren()
  chapterRows.length = 0
  liveSections = []
  liveIndex = -1
  const length = show && fullShow ? songLength(show) : 0
  for (const [i, chapter] of chapters.entries()) {
    const row = document.createElement('div')
    row.className = 'track'
    row.draggable = true
    row.innerHTML =
      icon('grip-vertical') +
      '<button class="pick"><span class="num"></span><span class="trackname"></span><span class="duration"></span></button><button class="more" title="Chapter options">' +
      icon('ellipsis') +
      '</button>'
    row.querySelector('.num').textContent = pad(i + 1)
    row.querySelector('.trackname').textContent = chapter.title
    row.querySelector('.duration').textContent = clock((chapter.length * 60) / show.speed)
    row.querySelector('.pick').title = 'Cue ' + chapter.title
    row.querySelector('.pick').onclick = (e) => {
      if (i === currentChapter) return
      e.preventDefault()
      cueChapter(i)
    }
    row.querySelector('.more').onclick = (e) => chapterMenu(e.currentTarget, i)
    row.oncontextmenu = (e) => {
      e.preventDefault()
      chapterMenu(row, i)
    }
    chapterRows.push(row)
    chapterList.append(row)
    if (i) {
      const mark = document.createElement('i')
      mark.className = 'chapterMark'
      mark.style.left = (chapter.start / length) * 100 + '%'
      $('markers').append(mark)
    }
  }
  chapterList.append(draftSections)
}
function chapterMenu(anchor, i) {
  choices(anchor, [
    ['pencil', 'Rename chapter', () => editChapter(i)],
    [
      'corner-down-right',
      'Play next',
      () => reorderChapter(i, currentChapter + Number(i > currentChapter)),
      i === currentChapter || i === currentChapter + 1,
    ],
    ['arrow-up', 'Move up', () => reorderChapter(i, i - 1), !i],
    ['arrow-down', 'Move down', () => reorderChapter(i, i + 1), i === chapters.length - 1],
  ])
}
function reorderChapter(from, to) {
  if (from === to) return
  if (!$('revertShow').disabled) return notice('Apply or revert your draft before moving songs.')
  commitSections(moveChapter(show, from, to, position))
}
enableOrdering(chapterList, reorderChapter)
$('chapterToggle').onclick = () => {
  chapterList.hidden = !chapterList.hidden
  $('chapterToggle').setAttribute('aria-expanded', !chapterList.hidden)
  if (!chapterList.hidden) chapterRows[currentChapter]?.scrollIntoView({ block: 'nearest' })
}
$('addChapter').onclick = () => editChapter()
function editChapter(index) {
  if (!$('revertShow').disabled && (show || showText.value.trim()))
    return notice('Apply or revert your draft before changing chapters.')
  const pageView = inPageView(show)
  const chapter = chapters[index]
  // Capture the requested mark before the operator types a name during playback.
  const mark = Number($('seek').value)
  const text = appliedText()
  const cursor =
    text.slice(text.length - text.trimStart().length, showText.selectionStart).split('\n').length -
    1
  const locations =
    chapter || !show
      ? ''
      : pageView
        ? '<p>Mark the reading line in this view. The text view has its own chapters.</p>'
        : '<label>Song starts<select id="chapterLocation"><option value="guide">At the reading line</option><option value="cursor">At the editor cursor</option><option value="end">At the end of the script</option></select></label>'
  popup(
    chapter ? 'Rename chapter' : 'Add song chapter',
    '<label>Song title<input id="chapterName" required pattern=".*\\S.*" autofocus></label>' +
      locations,
    chapter ? 'Rename' : 'Apply live',
    () => {
      const title = $('chapterName').value.trim()
      if (pageView) {
        const i = chapter ? index : chapterAt(chapters, mark)
        const at = chapter ? chapter.start : mark
        if (
          (!chapter && chapters.length > 1 && at - chapters[i].start < 1e-6) ||
          !markPage(show, at, 'title', title)
        ) {
          notice('Move the guide inside a song to mark a new chapter.')
          return false
        }
        return commitSections(position)
      }
      const rows = show ? lines(text) : []
      const location = $('chapterLocation')?.value
      const start =
        chapter?.start ??
        (location === 'end'
          ? rows.length
          : location === 'cursor'
            ? Math.min(cursor, rows.length)
            : Math.floor(mark))
      const replace = chapters.some((c) => c.start === start && c.marked)
      if (replace && !chapter) {
        notice('A chapter already starts here. Choose another line.')
        return false
      }
      rows.splice(start, Number(replace), '# ' + title)
      const script = rows.join('\n')
      const next =
        !replace && start <= position && start < rows.length - 1 ? position + 1 : position
      if (!show) show = song(showTitle.value.trim() || 'Untitled show', script)
      else show.text = script
      commitSections(next)
      if (start === rows.length - 1)
        requestAnimationFrame(() => {
          editor.revealScript()
          showText.focus()
          showText.setSelectionRange(script.length, script.length)
          showText.scrollTop = showText.scrollHeight
        })
    },
    true,
  )
  $('chapterName').value = chapter?.title ?? ''
  if ($('chapterLocation') && chapters.some((c) => c.marked && c.start === Math.floor(mark)))
    $('chapterLocation').value = 'end'
  $('chapterName').select()
}

let draftTimer
function refreshDraftMarkers() {
  clearTimeout(draftTimer)
  const text = showText.value
  const markers = fullShow && text !== appliedText() ? changedMarkers(appliedText(), text) : []
  for (const host of [draftSections, $('jumpDraft')]) {
    host.hidden = !markers.length
    host.replaceChildren()
    if (!markers.length) continue
    const label = document.createElement('strong')
    label.textContent = 'Private draft · Select to edit'
    host.append(label)
    for (const marker of markers) {
      const button = document.createElement('button')
      button.textContent = marker.name
      button.title = 'Edit ' + marker.name + ' in the draft'
      if (marker.song) button.className = 'draftSong'
      button.onclick = () => {
        songJump.close()
        workspace(false)
        editor.revealScript()
        selectInEditor(showText, marker.start, marker.length)
      }
      host.append(button)
    }
  }
}
function updateEditor(event) {
  const changed = showText.value !== appliedText()
  const pending = changed || showTitle.value !== (show?.title ?? '')
  const pages = inPageView(show)
  $('draftBadge').hidden = !pending
  clearTimeout(draftTimer)
  if (changed && event?.type === 'input') {
    // The full-window editor already maintains its own outline. Sync the sidebar when it closes.
    if (!$('scriptDialog').matches(':modal')) draftTimer = setTimeout(refreshDraftMarkers, 100)
  } else refreshDraftMarkers()
  $('revertShow').disabled = !pending
  $('applyShow').disabled = !pending || (!showText.value.trim() && !show?.pages)
  $('exportShow').disabled = !show || pending
  $('findLine').disabled = !showText.value.trim() || !show
  $('showHint').classList.toggle('pending', pending)
  $('showHint').textContent = pending
    ? pages && changed && showText.value.trim()
      ? 'Apply to switch to text at roughly the same point in the show.'
      : 'Private draft. Apply to update the prompter and save.'
    : pages && !show.text.trim()
      ? 'No text detected. Type a transcript here to switch to text.'
      : pages
        ? 'Page and text chapters are separate. Apply edits to switch to text.'
        : api.tablet
          ? 'Tap a line and choose a marker. Tap ••• for more.'
          : 'Click a line, then choose a marker. Right-click for more.'
}
function resetEditor() {
  showTitle.value = show?.title ?? ''
  showText.value = appliedText()
  updateEditor()
  editor.reset()
}
function textPosition(text) {
  if (inPageView(show)) return (position / preview.end) * lines(text).length
  return editor.mapPosition(appliedText(), text, position)
}
function findLine() {
  workspace(false)
  editor.revealScript()
  showText.focus()
  if (!show || !showText.value.trim()) return
  const text = showText.value
  const rows = lines(text)
  const i = Math.min(rows.length - 1, Math.floor(textPosition(text)))
  const start =
    text.length - text.trimStart().length + rows.slice(0, i).join('\n').length + Number(i > 0)
  selectInEditor(showText, start, rows[i].length)
}
showText.oninput = showTitle.oninput = updateEditor
$('scriptDialog').addEventListener('close', refreshDraftMarkers)
$('songJump').addEventListener('beforetoggle', (e) => {
  if (e.newState === 'open' && fullShow) refreshDraftMarkers()
})
$('findLine').onclick = findLine
$('revertShow').onclick = resetEditor
$('applyShow').title = api.mac ? 'Apply live (⌘ Enter)' : 'Apply live (Ctrl Enter)'
$('applyShow').onclick = () => {
  const text = showText.value
  const title = showTitle.value.trim() || 'Untitled show'
  if (!show) show = song(title, text)
  else if (text !== appliedText()) {
    const useText = !!text.trim()
    const next = useText ? textPosition(text) : position / preview.end
    show.text = text
    if (show.pages) show.useText = useText
    jumpTo(useText ? next : next * songLength(show))
  }
  show.title = showTitle.value = title
  editor.reset()
  render()
  save()
}
function openShow(next, fromCurrent = false) {
  function load() {
    if (!fromCurrent) play(false)
    if (!fullShow) setPosition = position
    fullShow = true
    show = next
    if (!fromCurrent) jumpTo(0)
    resetEditor()
    workspace(false)
    render()
    save()
    if (!show) {
      editor.revealScript()
      showText.focus()
    }
  }
  if (!show && !showTitle.value && !showText.value) return load()
  popup(
    'Replace Full Show?',
    '<p id="showSummary"></p><p>This replaces the current show and any private draft. Export first to keep a copy. Your setlist stays intact.</p>',
    'Replace',
    load,
    true,
  )
  $('showSummary').textContent = next ? 'Open ' + next.title : 'Start a blank show'
}
$('newShow').onclick = () => openShow()
$('exportShow').onclick = async () => {
  try {
    if (await api.export(show.title, JSON.stringify(showFile(show), null, 2)))
      notice('Show exported')
  } catch (error) {
    report(error)
  }
}

function edit(s) {
  popup(
    s ? 'Edit song' : 'New song',
    `<label>Song title<input id="name" required pattern=".*\\S.*" autofocus></label>
    ${s?.pages ? '<p>Edits affect the text view only. Check the wording and line breaks before performing. Original pages stay intact.</p>' : ''}
    <label>Lyrics or script<textarea id="text" placeholder="Use [Verse 1] or [Chorus] for highlighted cues." ${s?.pages ? '' : 'required'}></textarea></label>`,
    s ? 'Save changes' : 'Add to setlist',
    () => {
      const title = $('name').value.trim(),
        text = $('text').value
      if (s) {
        if (s.pages && s.text !== text) s.useText = !!text.trim()
        Object.assign(s, { title, text })
        if (s.id === selected) jumpTo(0)
        render()
        save()
      } else {
        const item = song(title, text)
        set.songs.push(item)
        select(item.id, true)
      }
    },
  )
  $('name').value = s?.title || ''
  $('text').value = s?.text || ''
}
$('edit').onclick = () => {
  if (!fullShow) return edit(active())
  workspace(false)
  $('expandScript').click()
}
$('pdfView').onclick = () => {
  const s = active()
  const switchView = (useText) => {
    const progress = position / preview.end
    s.useText = useText
    if (!fullShow) return select(s.id, true)
    jumpTo(progress * songLength(s))
    render()
    save()
  }
  choices($('pdfView'), [
    ['folder-open', s.image ? 'Original image' : 'PDF pages', () => switchView(false), !s.useText],
    ['type', 'Editable text', () => switchView(true), s.useText || !s.text.trim()],
    ['pencil', s.text.trim() ? 'Review text' : 'Add text manually', () => $('edit').click()],
  ])
}
$('add').onclick = $('first').onclick = () => (fullShow ? $('scripts').click() : edit())
function songMenu(anchor, s, i) {
  choices(anchor, [
    ['pencil', 'Edit song', () => edit(s)],
    ['audio-lines', 'Open in Full Show', () => openShow({ ...s, id: songId() }, s.id === selected)],
    [
      'corner-down-right',
      'Play next',
      () => reorder(s.id, index() + (i < index() ? 0 : 1)),
      s.id === selected || i === index() + 1,
    ],
    ['arrow-up', 'Move up', () => reorder(s.id, i - 1), !i],
    ['arrow-down', 'Move down', () => reorder(s.id, i + 1), i === set.songs.length - 1],
    [
      'copy',
      'Duplicate',
      () => {
        set.songs.splice(i + 1, 0, { ...s, id: songId(), title: s.title + ' (copy)' })
        setChanged()
      },
    ],
    [
      'trash-2',
      'Remove',
      () => {
        lastSet = { set: structuredClone(set), selected }
        set.songs.splice(i, 1)
        if (s.id === selected) select((set.songs[i] || set.songs.at(-1))?.id, true)
        else setChanged()
        notice('Song removed. Undo in setlist options.')
      },
    ],
  ])
}
function replaceSet(next) {
  lastSet = { set, selected }
  set = next
  select(set.songs[0]?.id, true)
}
function nameSet(fresh = false) {
  popup(
    fresh ? 'New setlist' : 'Rename setlist',
    `<label>Setlist name<input id="name" required pattern=".*\\S.*" autofocus></label>` +
      (fresh
        ? '<p>This replaces the current setlist and its autosave. Export first to keep a permanent copy.</p>'
        : ''),
    fresh ? 'Create setlist' : 'Rename',
    () => {
      const title = $('name').value.trim()
      if (fresh) replaceSet({ title, version: 1, songs: [] })
      else {
        set.title = title
        list()
        save()
      }
    },
  )
  if (!fresh) {
    $('name').value = set.title
    $('name').select()
  }
}
function openSetAsShow(source) {
  let text
  try {
    text = setlistText(source.songs)
  } catch (e) {
    return notice(e.message)
  }
  openShow(song(source.title, text, source.songs[0].speed))
}
function updateBanner() {
  const image = $('bannerImage')
  if (!set.banner) image.removeAttribute('src')
  else if (image.getAttribute('src') !== set.banner) image.src = set.banner
}
$('bannerFile').onchange = async (event) => {
  const [file] = event.target.files
  event.target.value = ''
  if (!file) return
  if (!imageFile.test(file.name)) return notice('Choose a supported image for the banner.')
  const destination = set
  const previous = set.banner
  try {
    const { src } = await importImage(file, 1200)
    if (set !== destination || set.banner !== previous) return
    set.banner = src
    updateBanner()
    save()
  } catch (error) {
    report(error)
  }
}
function resetBanner() {
  delete set.banner
  updateBanner()
  save()
}
$('title').onclick = () => nameSet()
$('files').onclick = () =>
  choices($('files'), [
    ['pencil', 'Rename setlist', () => nameSet()],
    [
      'upload',
      set.banner ? 'Change banner image…' : 'Choose banner image…',
      () => $('bannerFile').click(),
    ],
    ...(set.banner ? [['rotate-ccw', 'Restore default banner', resetBanner]] : []),
    ['folder-plus', 'New setlist', () => nameSet(true)],
    ['folder-open', 'Open setlist…', () => $('project').click()],
    ['audio-lines', 'Copy lyrics to Full Show', () => openSetAsShow(set), !set.songs.length],
    [
      'download',
      'Export setlist…',
      async () => {
        try {
          if (await api.export(set.title, JSON.stringify(set, null, 2))) notice('Setlist exported')
        } catch (e) {
          report(e)
        }
      },
    ],
    [
      'undo-2',
      'Restore previous set',
      () => {
        const prior = lastSet
        lastSet = { set, selected }
        set = prior.set
        select(prior.selected, true)
      },
      !lastSet,
    ],
  ])
async function importFiles(files) {
  if (!files.length) return
  try {
    const asShow = fullShow
    const destination = active()
    const originalSet = set
    function checkDestination() {
      if (asShow !== fullShow || originalSet !== set || (asShow && destination !== show))
        throw Error('The workspace changed during import. Please open the file again.')
    }
    if (asShow && files.length !== 1) throw Error('Choose one file for Full Show.')
    if (files.length === 1 && /\.prompi$/i.test(files[0].name)) {
      const next = readSet(JSON.parse(await files[0].text()))
      checkDestination()
      if (next.mode === 'show' || asShow) {
        if (next.songs.length !== 1) return openSetAsShow(next)
        return openShow(next.songs[0])
      }
      popup(
        'Open setlist?',
        '<p id="summary"></p><p>This replaces your current autosave. Export the current set first if you want a permanent copy.</p>',
        'Open',
        () => replaceSet(next),
      )
      $('summary').textContent = next.title + ' · ' + next.songs.length + ' songs'
      return
    }
    if (files.some((f) => !/\.(txt|md|text|pdf)$/i.test(f.name) && !imageFile.test(f.name)))
      throw Error('Choose PDFs, images, text files or a single Prompi file.')
    const additions = []
    for (const f of files) {
      const title = f.name.replace(/\.[^.]+$/, '').trim() || 'Untitled'
      if (/\.pdf$/i.test(f.name)) {
        const { importPDF } = await import('./pdf.mjs')
        const { pages, text } = await importPDF(f, (page, count) =>
          notice('Preparing ' + title + ' · ' + page + ' / ' + count, 30000),
        )
        additions.push({ ...song(title, text), pages, useText: asShow && !!text.trim() })
      } else if (imageFile.test(f.name)) {
        additions.push({ ...song(title, ''), pages: [await importImage(f)], image: true })
      } else additions.push(song(title, await f.text()))
    }
    checkDestination()
    if (asShow) {
      $('toast').hidePopover()
      return openShow(additions[0])
    }
    if (additions.some((s) => s.pages)) set.version = 2
    set.songs.push(...additions)
    if (!active()) select(additions[0].id, true)
    else {
      setChanged()
      timeline.scrollTop = timeline.scrollHeight
    }
    const noText = additions.some((s) => s.pages && !s.image && !s.text)
    notice(
      'Imported ' +
        additions.length +
        (additions.length === 1 ? ' song' : ' songs') +
        (noText ? ' · Some pages have no readable text. Using PDF view.' : ''),
      noText ? 6500 : 2600,
    )
  } catch (e) {
    report(e)
  }
}
$('import').onclick = $('openShow').onclick = () => $('scripts').click()
for (const id of ['scripts', 'project'])
  $(id).onchange = (e) => {
    importFiles([...e.target.files])
    e.target.value = ''
  }
document.ondragover = (e) => e.preventDefault()
document.ondrop = (e) => {
  e.preventDefault()
  if (!modal.open && !settings.open && !$('scriptDialog').matches(':modal') && !stage)
    importFiles([...e.dataTransfer.files])
}

function fillSlider(control) {
  const fraction =
    (control.valueAsNumber - Number(control.min)) / (Number(control.max) - Number(control.min))
  control.style.setProperty('--done', fraction * 100 + '%')
}
$('format').onclick = () => appearance()
function appearance(host) {
  const pages = inPageView(active())
  const html = `<div class="options appearance">
    ${
      pages
        ? active().image
          ? '<label>Invert image colors<input id="invertImage" type="checkbox"></label>'
          : '<label>Invert PDF colors<input id="darkPaper" type="checkbox"></label>'
        : `
    <label for="size">Text size <output id="px"></output></label><input id="size" type="range" min="24" max="120">
    <label>Center text<input id="centered" type="checkbox"></label>`
    }
    <label for="height">Reading line <output id="percent"></output></label><input id="height" type="range" min="15" max="70">
    <label class="master">Show guide<input id="showGuide" type="checkbox"></label>
    <fieldset id="appearance">
      <label>Arrows only<input id="arrowsOnly" type="checkbox"></label>
      <label>Arrows<input id="arrows" type="checkbox"></label>
      <label>Arrow color<input id="arrowColor" type="color"></label>
      <label for="arrowSize">Arrow size <output id="arrowPx"></output></label>
      <input id="arrowSize" type="range" min="10" max="60" step="2">
      <fieldset id="bandSettings">
      <label>Guide color<input id="guideColor" type="color"></label>
      <label for="bandHeight">Guide height <output id="bandPercent"></output></label>
      <input id="bandHeight" type="range" min="50" max="200" step="5">
      <label>Line highlight<input id="highlight" type="checkbox"></label>
      <label for="intensity">Opacity <output id="alpha"></output></label>
      <input id="intensity" type="range" min="1" max="60">
      <label>Border<select id="border">
        <option value="none">None</option><option value="lines">Top and bottom</option>
        <option value="box">Box</option><option value="round">Rounded</option>
        <option value="dash">Dashed</option>
      </select></label>
      <label for="thickness">Border width <output id="stroke"></output></label>
      <input id="thickness" type="range" min="1" max="8">
      </fieldset>
    </fieldset>
    <button type="button" id="resetGuide">Reset guide</button></div>`
  if (host) host.innerHTML = html
  else pop($('format'), html)
  const panel = (host || menu).querySelector('.appearance')
  const update = () => {
    for (const control of panel.querySelectorAll('input, select')) {
      const value = prefs[control.id === 'height' ? 'guide' : control.id]
      if (control.type === 'checkbox') control.checked = value
      else control.value = value
      if (control.type === 'range') fillSlider(control)
    }
    if (!pages) $('px').textContent = prefs.size + ' px'
    $('percent').textContent = prefs.guide + '%'
    $('bandPercent').textContent = prefs.bandHeight + '%'
    $('appearance').disabled = !prefs.showGuide
    $('bandSettings').disabled = prefs.arrowsOnly
    $('arrows').parentElement.hidden = prefs.arrowsOnly
    $('arrowSize').disabled = $('arrowColor').disabled = !prefs.arrowsOnly && !prefs.arrows
    $('arrowPx').textContent = prefs.arrowSize + ' px'
    $('intensity').disabled = !prefs.highlight
    $('thickness').disabled = prefs.border === 'none'
    $('alpha').textContent = prefs.intensity + '%'
    $('stroke').textContent = prefs.thickness + ' px'
  }
  update()
  panel.oninput = ({ target }) => {
    const key = target.id === 'height' ? 'guide' : target.id
    prefs[key] =
      target.type === 'checkbox'
        ? target.checked
        : target.type === 'range'
          ? target.valueAsNumber
          : target.value
    update()
    layout()
  }
  panel.onchange = savePreferences
  $('resetGuide').onclick = () => {
    Object.assign(prefs, guideDefaults, { guide: 33 })
    update()
    layout()
    savePreferences()
  }
}
$('speed').onclick = () => {
  pop(
    $('speed'),
    '<div class="options"><label for="rate">' +
      (inPageView(active()) ? 'Steps' : 'Lines') +
      ' per minute <output id="lpm"></output></label><input id="rate" type="range" min="4" max="90"></div>',
  )
  $('lpm').textContent = $('rate').value = active().speed
  fillSlider($('rate'))
  $('rate').oninput = (e) => {
    fillSlider(e.target)
    changeRate(Number(e.target.value), false)
    $('lpm').textContent = active().speed
  }
  $('rate').onchange = () => changeRate(Number($('rate').value))
}

const labels = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Equal: '+',
  Minus: '−',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −',
  MediaPlayPause: 'Media play',
  MediaTrackNext: 'Media next',
  MediaTrackPrevious: 'Media prev',
}
const label = (k) => labels[k] || k.replace(/^Key|^Digit/, '')
function controls() {
  const root = $('bindings')
  root.replaceChildren()
  for (const [action, title] of Object.entries(actions)) {
    const row = document.createElement('div')
    row.className = 'row'
    const span = document.createElement('span')
    span.textContent = title
    row.append(span)
    for (const [key, assigned] of Object.entries(bindings)) {
      if (assigned !== action) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label(key)
      b.title = 'Unbind ' + label(key)
      b.onclick = () => {
        delete bindings[key]
        listening = null
        controls()
        saveLocal()
      }
      row.append(b)
    }
    const learn = document.createElement('button')
    learn.type = 'button'
    learn.textContent = listening === action ? 'Press a switch…' : '+'
    learn.title = 'Bind to ' + title
    learn.className = 'listen'
    learn.onclick = () => {
      listening = listening === action ? null : action
      controls()
    }
    row.append(learn)
    root.append(row)
  }
}
function input(key) {
  if ((settings.open && $('keySettings').hidden) || $('scriptDialog').matches(':modal')) return
  if (modal.open || settings.open) {
    if (!$('bindings')) return
    if (listening) {
      bindings[key] = listening
      listening = null
      controls()
      saveLocal()
    }
    $('signal').textContent = label(key) + '  →  ' + (actions[bindings[key]] || 'Unassigned')
  } else if (!menu.matches(':popover-open')) run(bindings[key])
}
async function setupMidi() {
  if (prefs.midi && !midi) {
    try {
      midi = await navigator.requestMIDIAccess({ sysex: false })
    } catch (e) {
      prefs.midi = false
      saveLocal()
      if ($('midi')) $('midi').checked = false
      report(e)
      return
    }
    midi.onstatechange = setupMidi
  }
  if (!midi) return
  for (const port of midi.inputs.values()) {
    port.onmidimessage = prefs.midi
      ? (e) => {
          const key = midiKey(e.data)
          if (key) input(key)
        }
      : null
  }
  if ($('ports'))
    $('ports').textContent = prefs.midi
      ? [...midi.inputs.values()].map((p) => p.name).join(', ') || 'No MIDI inputs detected'
      : ''
}
$('controls').onclick = () => bindingSettings()
function bindingSettings(host) {
  const html = `<p>Pair a Bluetooth remote or plug in a USB pedal in keyboard mode. Test a button here. Use + to learn a key or MIDI message. Click a binding to remove it. Esc leaves stage mode.</p>
    <div class="row presets"><button type="button" id="default">Reset defaults</button><button type="button" id="solo">Solo pedals · Play / Next</button></div>
    <div id="signal" role="status">Waiting for a key or pedal…</div>
    <div id="bindings"></div>
    <label><input type="checkbox" id="midi"> Listen to MIDI inputs</label><p id="ports"></p>`
  if (host) host.innerHTML = html
  else popup('Controls', html, 'Done')
  controls()
  $('midi').checked = prefs.midi
  $('midi').onchange = () => {
    prefs.midi = $('midi').checked
    setupMidi()
    saveLocal()
  }
  setupMidi()
  for (const id of ['default', 'solo'])
    $(id).onclick = () => {
      bindings = { ...(id === 'default' ? defaults : solo) }
      listening = null
      $('signal').textContent =
        id === 'solo'
          ? 'First pedal plays or pauses. Second cues the next song.'
          : 'Defaults restored'
      controls()
      saveLocal()
    }
}
document.addEventListener('keydown', (e) => {
  if (visuals?.open && (!visuals.dashboard || e.code === 'Escape' ||
    e.target.closest('select, textarea, input:not([type=range]), :popover-open'))) return
  if (e.target.closest('#assistantPanel')) return
  if (settings.open) {
    if (
      !$('keySettings').hidden &&
      e.code !== 'Escape' &&
      e.code !== 'Tab' &&
      (listening || !['Space', 'Enter'].includes(e.code))
    ) {
      e.preventDefault()
      input(e.code)
    }
    return
  }
  if ($('markerMenu').matches(':popover-open')) return
  if (e.target === showText || e.target === showTitle || e.target === $('editorTitle')) {
    if (!e.isComposing && e.code === 'Escape' && !$('scriptDialog').matches(':modal'))
      e.target.blur()
    if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.code === 'Enter') {
      e.preventDefault()
      $('applyShow').click()
      e.target.blur()
    }
    return
  }
  if ($('scriptDialog').matches(':modal')) return
  if ($('composer').matches(':popover-open') || $('screens').matches(':popover-open')) return
  if (e.code === 'Space' && e.target.matches('input[type=checkbox]:focus-visible')) return
  if (e.code === 'Escape') {
    if (
      sectionPanel.matches(':popover-open') ||
      $('songJump').matches(':popover-open') ||
      (modal.open && !listening)
    )
      return
    if (listening) {
      e.preventDefault()
      listening = null
      controls()
    } else if (stage) setStage(false)
    else if (
      !modal.open &&
      !document.querySelector(':popover-open') &&
      !$('broadcast').hidden &&
      !document.body.classList.contains('collapsed')
    )
      workspace(false)
    return
  }
  if (
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.isComposing ||
    !e.code ||
    /^(Tab|Shift|Control|Alt|Meta|CapsLock|Unidentified)/.test(e.code)
  )
    return
  if (modal.open && !$('bindings')) return
  if (menu.matches(':popover-open')) return
  if (!modal.open && !stage && e.target.matches('input[type=range]') && e.code.startsWith('Arrow'))
    return
  if (
    !listening &&
    e.code === 'Enter' &&
    e.target.matches('button:focus-visible') &&
    !stage &&
    !modal.open
  )
    return
  if (!modal.open && !Object.hasOwn(bindings, e.code)) return
  e.preventDefault()
  if (e.repeat && (modal.open || !['faster', 'slower', 'down', 'up'].includes(bindings[e.code])))
    return
  input(e.code)
})
// Mouse clicks must not leave a focused button that consumes the next pedal press.
document.addEventListener('click', (e) => {
  if (e.detail && !modal.open)
    e.target.closest('button,input[type=range],#broadcast input,#continuous')?.blur()
})
try {
  const data = JSON.parse(await api.load())
  if (data) {
    set = readSet(data.set)
    selected = (set.songs[data.index] || set.songs[0])?.id
    if (data.show) show = readSet(data.show).songs[0]
    fullShow = !!data.fullShow
    prefs = { ...prefs, ...data.prefs }
    editor.restoreLayout(data.editorLayout)
    production = data.production
    mediaList = data.mediaList === true
    visualsEnabled = data.visualsEnabled ?? !!production?.clips?.length
    if (typeof data.audioOutput === 'string') audioOutput = data.audioOutput
    prefs.arrowColor = data.prefs?.arrowColor ?? prefs.guideColor
    prefs.mirror = !!prefs.mirror
    prefs.flip = !!prefs.flip
    prefs.safeArea = clamp(Math.round(Number(prefs.safeArea)) || 0, 0, 10)
    bindings = data.bindings || { ...defaults }
  }
} catch {
  autoSave = false
  notice(
    'Could not read the last session. Autosave disabled to preserve it. Export your work.',
    10000,
  )
}
showOutputState()
resetEditor()
workspace(false)
render()
if (prefs.midi) setupMidi()

// The desktop owns playback and persistence. Each browser renders the same
// logical line using its own viewport, while drafts stay on the editing device.
function applyRemote(change) {
  const switching = 'fullShow' in change && fullShow !== change.fullShow
  const redraw =
    switching ||
    change.documents ||
    ('index' in change && index() !== change.index) ||
    ('continuous' in change && $('continuous').checked !== change.continuous)
  if (redraw && (modal.open || (change.documents && !$('revertShow').disabled))) return false
  if (switching) {
    if (fullShow) showPosition = position
    else setPosition = position
    fullShow = change.fullShow
    workspace(false)
  }
  if (change.documents) {
    set = change.documents.set
    show = change.documents.show
    lastSet = null
    menu.hidePopover()
    sectionPanel.hidePopover()
    resetEditor()
    $('editorTitle').value = showTitle.value
    revision++
  }
  if ('index' in change) selected = set.songs[change.index]?.id
  if ('continuous' in change) $('continuous').checked = change.continuous
  if (change.prefs) Object.assign(prefs, change.prefs)
  if ('position' in change) jumpTo(change.position)
  if (redraw) render()
  else if (change.prefs) layout()
  else if ('position' in change) paint()
  if (change.speed && active() && change.speed !== active().speed) changeRate(change.speed, false)
  if ('playing' in change && change.playing !== playing) play(change.playing)
  if (!active() && playing) play(false)
  if ('stage' in change && change.stage !== stage) setStage(change.stage)
  if ('output' in change) chooseOutput(change.output)
  if (outputId !== null) {
    if ('black' in change && change.black !== black) $('blackout').click()
    if (!black && 'message' in change && (change.message !== performerMessage || !api.tablet)) {
      setMessage(change.message, change.seconds)
      syncOutput()
    }
  }
  return true
}
if (api.tablet) {
  api.subscribe((state, output) => {
    const change = { ...state.transport }
    if (state.documents)
      change.documents = {
        set: readSet(state.documents.set),
        show: state.documents.show ? readSet(state.documents.show).songs[0] : undefined,
      }
    if (JSON.stringify(displays) !== JSON.stringify(state.displays)) output(state.displays)
    const adjusting = document.querySelector('input[type=range]:active')
    if (adjusting && !change.documents) return true
    // Include inactive rates too, so a later tablet edit cannot revert earlier speed changes.
    if (!change.documents) {
      let refresh = false
      set.songs.forEach((song, i) => {
        if ((!fullShow && i === index()) || state.rates[i] === song.speed) return
        song.speed = state.rates[i]
        refresh = true
      })
      if (!fullShow && show) show.speed = state.showRate
      if (refresh && !fullShow) list()
    }
    if (document.body.classList.contains('phone')) delete change.stage
    if (JSON.stringify(prefs) !== JSON.stringify(state.prefs)) change.prefs = state.prefs
    if (
      !change.documents &&
      change.playing === playing &&
      change.index === index() &&
      change.fullShow === fullShow &&
      Math.abs(position - change.position) < (playing ? 0.15 : 0.001)
    )
      delete change.position
    return applyRemote(change)
  })
} else {
  const { validateChanges } = await import('./remote-host.mjs')
  const { setupVisuals } = await import('./visuals.mjs')
  const enableVisuals = $('enableVisuals')
  $('visualSettings').hidden = false
  enableVisuals.checked = visualsEnabled
  enableVisuals.onchange = () => {
    if (!enableVisuals.checked && visuals.active) {
      enableVisuals.checked = true
      notice('Stop stage playback and disconnect visual outputs before hiding the controls.')
      return
    }
    visualsEnabled = enableVisuals.checked
    visuals.showControls(visualsEnabled)
    saveLocal()
  }

  // Song cue IDs survive setlist reordering and the new playback IDs assigned on import.
  function visualKey(item, title, occurrence) {
    item.visualKey ??= songId()
    return title === undefined ? item.visualKey : item.visualKey + ':' + title + ':' + occurrence
  }
  function promptSongs() {
    const items = set.songs.map((item, i) => ({
      key: visualKey(item),
      title: item.title,
      i,
      start: 0,
      fullShow: false,
    }))
    const counts = new Map()
    for (const [i, chapter] of (fullShow ? chapters : chaptersFor(show)).entries()) {
      const { title, start } = chapter
      const occurrence = counts.get(title) || 0
      counts.set(title, occurrence + 1)
      items.push({ key: visualKey(show, title, occurrence), title, i, start, fullShow: true })
    }
    return items
  }
  visuals = setupVisuals({
    warn: (message) => notice(message, 6500),
    api,
    icon,
    clock,
    run,
    enableOrdering,
    choices,
    visualsEnabled,
    get audioOutput() {
      return audioOutput
    },
    setAudioOutput(id) {
      audioOutput = id
      saveLocal()
    },
    promptSongs,
    startSong(key) {
      const matches = promptSongs().filter((s) => s.key === key)
      if (matches.length !== 1) return false
      const target = matches[0]
      const change = { fullShow: target.fullShow, position: target.start }
      if (!target.fullShow) change.index = target.i
      if (!applyRemote(change)) return false
      api.queue?.(change)
      play(true)
      saveLocal()
      return true
    },
    mediaList,
    setMediaList(on) {
      mediaList = on
      saveLocal()
    },
    production,
    dockReader(slot) {
      // Keep the same reader, scrubber and playback clock in both operator views.
      if (slot) slot.append(reader, scrub)
      else {
        const footer = document.querySelector('main > footer')
        footer.before(reader)
        footer.prepend(scrub)
      }
      layout()
    },
    blankLyrics() {
      if (outputId !== null) $('blackout').click()
    },
    save(next) {
      production = next
      saveLocal()
    },
    transport() {
      const i = fullShow ? currentChapter : index()
      const songs = fullShow ? chapters : set.songs
      const item = active()
      let key = ''
      if (item && songs[i]) {
        const title = songs[i].title
        key = fullShow
          ? visualKey(item, title, chapters.slice(0, i).filter((c) => c.title === title).length)
          : visualKey(item)
      }
      const row = Math.floor(Number($('seek').value)) + (entry?.start ?? 0)
      return {
        i,
        key,
        playing,
        black,
        rate: $('speed').textContent,
        message: performerMessage,
        title: fullShow ? show?.title || 'Full Show' : set.title,
        titles: songs.map((s) => s.title),
        line: inPageView(item) ? 'Page view' : $('lyrics').children[row]?.textContent || '',
      }
    },
    select(i) {
      if (fullShow) cueChapter(i)
      else if (set.songs[i]) select(set.songs[i].id)
    },
    snapshot() {
      if (!$('revertShow').disabled) throw Error('Apply or revert the Full Show draft first.')
      return { ...documents(), index: index(), fullShow }
    },
    canOpen() {
      if (playing || outputId !== null)
        throw Error('Pause the prompter and stop performer output before opening a show.')
      if (!$('revertShow').disabled) throw Error('Apply or revert the Full Show draft first.')
    },
    restore(data) {
      const next = readSet(data.set)
      const script = data.show ? readSet(data.show).songs[0] : undefined
      set = next
      show = script
      selected = (set.songs[data.index] || set.songs[0])?.id
      lastSet = null
      production = data.production
      fullShow = !!data.fullShow
      showPosition = setPosition = 0
      jumpTo(0)
      resetEditor()
      workspace(false)
      render()
      save()
    },
  })
  const { setupAssistant } = await import('./assistant.mjs')
  assistant = setupAssistant({
    api,
    icon,
    project: () => ({
      title: set.title,
      selected: fullShow ? 'show' : index() + 1,
      revision,
      songs: set.songs.map(({ title, text }) => ({ title, text })),
      show: { title: showTitle.value, text: showText.value },
    }),
    apply(change, base) {
      const { title, text, action } = change
      if (action === 'show' || action === 'append') {
        if (change.fromSetlist && revision !== base.revision)
          throw Error('The setlist changed. Ask again.')
        if (
          action === 'show' &&
          (base.show.title !== showTitle.value || base.show.text !== showText.value)
        )
          throw Error('The draft changed. Ask again using the latest version.')
        if (action === 'append') {
          showText.value = [showText.value.trimEnd(), '# ' + title + '\n' + text]
            .filter(Boolean)
            .join('\n\n')
        } else {
          showTitle.value = title
          showText.value = text
        }
        editor.reset()
        updateEditor()
        if (!playing && !fullShow) switchScript(true)
        if (fullShow) editor.revealScript()
        return 'Updated the private Full Show draft. Review it before Apply live.'
      }
      if (action === 'add') {
        const next = song(title, text)
        set.songs.push(next)
        if (!selected) {
          selected = next.id
          render()
          save()
        } else setChanged()
        return 'Added to ' + set.title + '.'
      }
      if (action !== 'edit' || revision !== base.revision)
        throw Error('The setlist changed. Ask again.')
      const item = set.songs[change.number - 1]
      if (playing && !fullShow && (item === active() || continuous()))
        throw Error('Pause playback before changing the live script.')
      if (item === active())
        jumpTo(inPageView(item) ? 0 : editedPosition(item.text, text, position))
      Object.assign(item, { title, text })
      if (item.pages) item.useText = true
      render()
      save()
      return 'Saved changes to ' + title + '.'
    },
  })
  api.onRemote((id, request) => {
    try {
      const { changes, revision: expected } = request
      const editing = Object.keys(changes).length > 0
      if (editing) {
        if (expected !== revision)
          return api.remoteReply(id, { error: 'Another operator changed the show.' })
        const change = validateChanges(changes, set.songs.length)
        if (!applyRemote(change))
          return api.remoteReply(id, { error: 'Finish editing on the computer first.' })
        if (
          change.documents ||
          change.prefs ||
          change.speed ||
          'index' in change ||
          'fullShow' in change
        )
          saveLocal()
      }
      api.remoteReply(id, {
        revision,
        displays,
        prefs: { ...prefs, midi: false },
        rates: set.songs.map((song) => song.speed),
        showRate: show?.speed,
        documents: !editing && expected !== revision ? documents() : undefined,
        transport: {
          index: index(),
          fullShow,
          position,
          playing,
          stage,
          speed: active()?.speed,
          black,
          message: performerMessage,
          continuous: $('continuous').checked,
        },
      })
    } catch {
      api.remoteReply(id, { error: 'Prompi could not apply the remote change.' })
    }
  })
}

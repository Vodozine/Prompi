import {
  actions,
  defaults,
  solo,
  midiKey,
  move,
  clamp,
  song,
  readSet,
  inPageView,
  songLength,
  demo,
  displayedLine,
  stepDuration,
} from './model.mjs'
import { createReader, orientationTransform } from './reader.mjs'

const $ = (id) => document.getElementById(id)
const api = window.prompi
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
  sentText,
  sentPages
let performerMessage = '',
  messageTimer
let autoSave = true,
  toastTimer
const index = () => set.songs.findIndex((s) => s.id === selected)
const active = () => set.songs[index()]
const pad = (n) => String(n).padStart(2, '0')
const clock = (seconds) => Math.floor(seconds / 60) + ':' + pad(Math.floor(seconds % 60))
const duration = (s) => (60 * songLength(s)) / s.speed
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
    position,
    steps,
    black,
    rate: playing && s ? s.speed : 0,
    at: performance.timeOrigin + (playing ? lastTime : performance.now()),
  }
  const data = { clock, message: performerMessage }
  const pages = inPageView(s) ? s.pages : null
  const text = pages ? null : (s?.text ?? null)
  if (sentText !== text || sentPages !== pages) {
    sentText = data.text = text
    sentPages = data.pages = pages
    withLayout = true
  }
  if (withLayout) data.prefs = prefs
  api.sync(data).catch(report)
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
  setMessage(text, Number($('messageDuration').value))
  $('messageText').value = ''
  $('composer').hidePopover()
  syncOutput()
}
$('clearMessage').onclick = () => {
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
  $('blackout').innerHTML = icon(black ? 'eye' : 'eye-off') + '<span>' + $('blackout').title + '</span>'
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
api.onOutput(({ screens, target, message }) => {
  if (message) notice(message, 6000)
  const changed = outputId !== target
  if (changed) {
    outputId = target
    black = false
    sentText = undefined
    sentPages = undefined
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
      (operator ? ' · Operator' : id === target ? ' · Performer' : ' · Start output')
    b.append(caption)
    b.disabled = operator || id === target
    b.setAttribute('aria-pressed', id === target)
    b.onclick = () => chooseOutput(id)
    $('displayList').append(b)
  }
})
async function storeSession() {
  if (!autoSave) throw Error('Autosave unavailable. Export your setlist to keep it.')
  await api.store(JSON.stringify({ set, index: index(), prefs, bindings }))
}
function save() {
  storeSession().catch((err) => notice('Autosave failed. Export your setlist. ' + err.message, 7000))
}
function list() {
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
    el.querySelector('.pick').onclick = () => {
      if (!current) select(s.id)
    }
    el.querySelector('.more').onclick = (e) => songMenu(e.currentTarget, s, i)
    el.oncontextmenu = (e) => {
      e.preventDefault()
      songMenu(el, s, i)
    }
    el.onkeydown = (e) => {
      if (e.altKey && ['ArrowDown', 'ArrowUp'].includes(e.code)) {
        e.preventDefault()
        reorder(s.id, i + (e.code === 'ArrowDown' ? 1 : -1))
        timeline.querySelector('[data-id="' + s.id + '"] .pick').focus()
      }
    }
    el.ondragstart = (e) => {
      e.dataTransfer.setData('application/x-prompi', s.id)
      e.dataTransfer.effectAllowed = 'move'
    }
    timeline.append(el)
  })
  const i = index()
  $('following').textContent = set.songs[i + 1]?.title || (i < 0 ? '—' : 'End of set')
  for (const id of ['prev', 'stagePrev']) $(id).disabled = i <= 0
  for (const id of ['next', 'stageNext']) $(id).disabled = i < 0 || i >= set.songs.length - 1
}
function reorder(id, target) {
  if (move(set.songs, id, target)) {
    list()
    save()
  }
}
function clearMark() {
  timeline.querySelectorAll('.before,.after').forEach((el) => el.classList.remove('before', 'after'))
}
function dropAt(e) {
  const rows = [...timeline.children]
  const before = rows.find((el) => e.clientY < el.getBoundingClientRect().top + el.offsetHeight / 2)
  if (before) {
    before.classList.add('before')
    return rows.indexOf(before)
  }
  rows.at(-1)?.classList.add('after')
  return rows.length
}
timeline.ondragover = (e) => {
  if (!e.dataTransfer.types.includes('application/x-prompi')) return
  e.preventDefault()
  clearMark()
  const rect = timeline.getBoundingClientRect()
  if (e.clientY < rect.top + 32) timeline.scrollTop -= 18
  if (e.clientY > rect.bottom - 32) timeline.scrollTop += 18
  dropAt(e)
}
timeline.ondragleave = document.ondragend = clearMark
timeline.ondrop = (e) => {
  const id = e.dataTransfer.getData('application/x-prompi')
  if (!id) return
  e.stopPropagation()
  e.preventDefault()
  const spot = dropAt(e)
  clearMark()
  reorder(id, spot - Number(set.songs.findIndex((s) => s.id === id) < spot))
}

function select(id) {
  play(false)
  selected = id
  jumpTo(0)
  render()
  if (stage && active()) notice(active().title + ' · Paused', 1800)
  save()
}
function render() {
  list()
  timeline.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  const s = active()
  $('current').textContent = s?.title || 'No song selected'
  $('empty').hidden = !!s
  for (const id of ['edit', 'toggle', 'stage', 'seek', 'speed', 'slower', 'faster', 'up', 'down'])
    $(id).disabled = !s
  $('pdfView').hidden = !s?.pages
  $('pdfView').textContent = inPageView(s) ? 'PDF ▾' : 'Text ▾'
  $('pdfView').title = 'Choose PDF pages or editable text'
  preview.script(s?.text, inPageView(s) ? s.pages : null)
  $('markers').replaceChildren()
  const rows = $('lyrics').children
  for (let i = 1; i < rows.length; i++) {
    if (!rows[i].classList.contains('cue')) continue
    const mark = document.createElement('i')
    mark.style.left = (i / rows.length) * 100 + '%'
    $('markers').append(mark)
  }
  updateRate()
  layout()
  playButtons()
}
function layout() {
  preview.layout(outputId === null ? prefs : { ...prefs, mirror: false, flip: false, safeArea: 0 })
  updateGlass()
  $('seek').max = preview.end
  paint(false)
  syncOutput(true)
}
function paint(send = true) {
  const end = preview.end
  position = clamp(position, 0, end)
  const now = timestamp()
  while (steps.length && now >= steps[0].at + stepDuration) steps.shift()
  const line = preview.paint(displayedLine(position, steps, now))
  $('seek').value = line
  $('seek').style.setProperty('--done', (end ? (line / end) * 100 : 0) + '%')
  const time = clock((line * 60) / (active()?.speed || 1))
  if ($('elapsed').textContent !== time) $('elapsed').textContent = time
  if (playing && position === end) play(false)
  else if (send) syncOutput()
}
function jumpTo(line) {
  steps.length = 0
  position = line
}
function stepLine(direction) {
  const target = clamp(position + direction, 0, preview.end)
  if (target === position) return
  steps.push({ at: timestamp(), delta: target - position })
  position = target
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
function play(on) {
  playing = on && !!active()
  if (playing) {
    $('toast').hidePopover()
    if (position >= preview.end && !steps.length) position = 0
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
  paint()
  if (persist) save()
}
function run(action) {
  if (!active()) return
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
  $('setPanel').hidden = tv
  $('broadcast').hidden = !tv
  $('setTab').setAttribute('aria-pressed', !tv)
  $('tvTab').setAttribute('aria-pressed', tv)
  $('orientation').setAttribute('aria-expanded', tv)
  if (tv) api.displays().catch(report)
  else timeline.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
}
$('setTab').onclick = () => workspace(false)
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
  save()
}
$('mirror').onclick = () => setOrientation({ mirror: !prefs.mirror, flip: prefs.flip })
$('resetGlass').onclick = () => setOrientation(orientations[0], 0)
$('safeArea').oninput = (e) => {
  prefs.safeArea = e.target.valueAsNumber
  layout()
}
$('safeArea').onchange = save
$('txHeight').oninput = (e) => {
  prefs.guide = e.target.valueAsNumber
  layout()
}
$('txHeight').onchange = save
for (const [id, key] of [
  ['txGuide', 'showGuide'],
  ['txCenter', 'centered'],
]) {
  $(id).onchange = (e) => {
    prefs[key] = e.target.checked
    layout()
    save()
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
function choices(anchor, rows) {
  pop(anchor, '')
  for (const [glyph, name, callback, disabled] of rows) {
    const b = document.createElement('button')
    b.innerHTML = icon(glyph) + name
    if (glyph === 'trash-2') b.className = 'danger'
    b.disabled = !!disabled
    b.onclick = () => {
      menu.hidePopover()
      callback()
    }
    menu.append(b)
  }
  // Position using the populated menu dimensions.
  const r = anchor.getBoundingClientRect()
  menu.style.top = clamp(r.bottom + 4, 8, innerHeight - menu.offsetHeight - 8) + 'px'
  menu.style.left = clamp(r.right - menu.offsetWidth, 8, innerWidth - menu.offsetWidth - 8) + 'px'
}
const settings = $('preferences')
const updateButton = $('updateAction')
let nextAction = 'check',
  updating = false
let updateMessage = 'Check for a newer stable version of Prompi.'
$('updateStatus').textContent = updateMessage
$('settings').onclick = async () => {
  if (playing) return notice('Pause playback before opening Settings.')
  settings.showModal()
  $('installedVersion').textContent = 'Prompi ' + (await api.version())
}
settings.oncancel = (e) => {
  if (updating && nextAction === 'install') e.preventDefault()
}
settings.onclose = () => {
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
function popup(heading, fields, confirm, submit) {
  play(false)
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
function edit(s) {
  popup(
    s ? 'Edit song' : 'New song',
    `<label>Song title<input id="name" required pattern=".*\\S.*" autofocus></label>
    ${s?.pages ? '<p>Edits affect the text view only. Check the wording and line breaks before performing. The PDF pages stay intact.</p>' : ''}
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
        select(item.id)
      }
    },
  )
  $('name').value = s?.title || ''
  $('text').value = s?.text || ''
}
$('edit').onclick = () => edit(active())
$('pdfView').onclick = () => {
  const s = active()
  const switchView = (useText) => {
    s.useText = useText
    select(s.id)
  }
  choices($('pdfView'), [
    ['folder-open', 'PDF pages', () => switchView(false), !s.useText],
    ['type', 'Editable text', () => switchView(true), s.useText || !s.text.trim()],
    ['pencil', s.text.trim() ? 'Review text' : 'Add text manually', () => edit(s)],
  ])
}
$('add').onclick = $('first').onclick = () => edit()
function songMenu(anchor, s, i) {
  choices(anchor, [
    ['pencil', 'Edit song', () => edit(s)],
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
        set.songs.splice(i + 1, 0, { ...s, id: crypto.randomUUID(), title: s.title + ' (copy)' })
        list()
        save()
      },
    ],
    [
      'trash-2',
      'Remove',
      () => {
        lastSet = { set: structuredClone(set), selected }
        set.songs.splice(i, 1)
        if (s.id === selected) select((set.songs[i] || set.songs.at(-1))?.id)
        else {
          list()
          save()
        }
        notice('Song removed. Undo in setlist options.')
      },
    ],
  ])
}
function replaceSet(next) {
  lastSet = { set, selected }
  set = next
  select(set.songs[0]?.id)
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
$('title').onclick = () => nameSet()
$('files').onclick = () =>
  choices($('files'), [
    ['pencil', 'Rename setlist', () => nameSet()],
    ['folder-plus', 'New setlist', () => nameSet(true)],
    ['folder-open', 'Open setlist…', () => $('project').click()],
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
        select(prior.selected)
      },
      !lastSet,
    ],
  ])
async function importFiles(files) {
  if (!files.length) return
  try {
    if (files.length === 1 && /\.prompi$/i.test(files[0].name)) {
      const next = readSet(JSON.parse(await files[0].text()))
      popup(
        'Open setlist?',
        '<p id="summary"></p><p>This replaces your current autosave. Export the current set first if you want a permanent copy.</p>',
        'Open',
        () => replaceSet(next),
      )
      $('summary').textContent = next.title + ' · ' + next.songs.length + ' songs'
      return
    }
    if (files.some((f) => !/\.(txt|md|text|pdf)$/i.test(f.name)))
      throw Error('Choose PDFs, text files or a single Prompi setlist.')
    const additions = []
    const destination = set
    for (const f of files) {
      const title = f.name.replace(/\.[^.]+$/, '').trim() || 'Untitled'
      if (/\.pdf$/i.test(f.name)) {
        const { importPDF } = await import('./pdf.mjs')
        const { pages, text } = await importPDF(f, (page, count) =>
          notice('Preparing ' + title + ' · ' + page + ' / ' + count, 30000),
        )
        additions.push({ ...song(title, text), pages })
      } else additions.push(song(title, await f.text()))
    }
    if (destination !== set)
      throw Error('The setlist changed during import. Import again into the current set.')
    if (additions.some((s) => s.pages)) set.version = 2
    set.songs.push(...additions)
    if (!active()) select(additions[0].id)
    else {
      list()
      save()
      timeline.scrollTop = timeline.scrollHeight
    }
    const noText = additions.some((s) => s.pages && !s.text)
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
$('import').onclick = () => $('scripts').click()
for (const id of ['scripts', 'project'])
  $(id).onchange = (e) => {
    importFiles([...e.target.files])
    e.target.value = ''
  }
document.ondragover = (e) => e.preventDefault()
document.ondrop = (e) => {
  e.preventDefault()
  if (!modal.open && !settings.open && !stage) importFiles([...e.dataTransfer.files])
}

function fillSlider(control) {
  const fraction =
    (control.valueAsNumber - Number(control.min)) / (Number(control.max) - Number(control.min))
  control.style.setProperty('--done', fraction * 100 + '%')
}
$('format').onclick = () => {
  const pages = inPageView(active())
  pop(
    $('format'),
    `<div class="options appearance">
    ${
      pages
        ? '<label>Invert PDF colors<input id="darkPaper" type="checkbox"></label>'
        : `
    <label for="size">Text size <output id="px"></output></label><input id="size" type="range" min="24" max="120">
    <label>Center text<input id="centered" type="checkbox"></label>`
    }
    <label for="height">Reading line <output id="percent"></output></label><input id="height" type="range" min="15" max="70">
    <label class="master">Show guide<input id="showGuide" type="checkbox"></label>
    <fieldset id="appearance">
      <label>Arrows<input id="arrows" type="checkbox"></label>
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
    <button type="button" id="resetGuide">Reset guide</button></div>`,
  )
  const panel = menu.querySelector('.appearance')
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
  panel.onchange = save
  $('resetGuide').onclick = () => {
    Object.assign(prefs, guideDefaults, { guide: 33 })
    update()
    layout()
    save()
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
  $('rate').onchange = save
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
        save()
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
  if (settings.open) return
  if (modal.open) {
    if (!$('bindings')) return
    if (listening) {
      bindings[key] = listening
      listening = null
      controls()
      save()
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
      save()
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
$('controls').onclick = () => {
  popup(
    'Controls',
    `<p>Pair a Bluetooth remote or plug in a USB pedal in keyboard mode. Test a button here. Use + to learn a key or MIDI message. Click a binding to remove it. Esc leaves stage mode.</p>
    <div class="row presets"><button type="button" id="default">Reset defaults</button><button type="button" id="solo">Solo pedals · Play / Next</button></div>
    <div id="signal" role="status">Waiting for a key or pedal…</div>
    <div id="bindings"></div>
    <label><input type="checkbox" id="midi"> Listen to MIDI inputs</label><p id="ports"></p>`,
    'Done',
  )
  controls()
  $('midi').checked = prefs.midi
  $('midi').onchange = () => {
    prefs.midi = $('midi').checked
    setupMidi()
    save()
  }
  setupMidi()
  for (const id of ['default', 'solo'])
    $(id).onclick = () => {
      bindings = { ...(id === 'default' ? defaults : solo) }
      listening = null
      $('signal').textContent =
        id === 'solo' ? 'First pedal plays or pauses. Second cues the next song.' : 'Defaults restored'
      controls()
      save()
    }
}
document.addEventListener('keydown', (e) => {
  if (settings.open) return
  if ($('composer').matches(':popover-open') || $('screens').matches(':popover-open')) return
  if (e.code === 'Space' && e.target.matches('#broadcast input[type=checkbox]:focus-visible')) return
  if (e.code === 'Escape') {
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
  if (e.repeat && (modal.open || !['faster', 'slower', 'down', 'up'].includes(bindings[e.code]))) return
  input(e.code)
})
// Mouse clicks must not leave a focused button that consumes the next pedal press.
document.addEventListener('click', (e) => {
  if (e.detail && !modal.open) e.target.closest('button,input[type=range],#broadcast input')?.blur()
})
try {
  const data = JSON.parse(await api.load())
  if (data) {
    set = readSet(data.set)
    selected = (set.songs[data.index] || set.songs[0])?.id
    prefs = { ...prefs, ...data.prefs }
    prefs.mirror = !!prefs.mirror
    prefs.flip = !!prefs.flip
    prefs.safeArea = clamp(Math.round(Number(prefs.safeArea)) || 0, 0, 10)
    bindings = data.bindings || { ...defaults }
  }
} catch {
  autoSave = false
  notice('Could not read the last session. Autosave disabled to preserve it. Export your work.', 10000)
}
showOutputState()
render()
if (prefs.midi) setupMidi()

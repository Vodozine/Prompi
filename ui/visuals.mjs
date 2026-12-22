import { panel } from './visuals-panel.mjs'
import { newProduction, validateProduction } from './production.mjs'
import { createMixer } from './visual-mixer.mjs'
import { audioOutput } from './audio-output.mjs'
import { stageLayout } from './stage-layout.mjs'
import { draw } from './visual-feed.mjs'
import { mediaLibrary } from './media-library.mjs'

function options(el, items, value) {
  el.replaceChildren(...items.map(([id, label]) => new Option(label, id)))
  if (value != null) el.value = value
}
function statusText(e) {
  return (e.message || String(e)).replace(/^Error invoking remote method .*?: Error: /, '')
}

export function setupVisuals(host) {
  const { api, icon, clock } = host
  const style = document.createElement('link')
  style.rel = 'stylesheet'
  style.href = 'visuals.css'
  document.head.append(style)
  const button = document.createElement('button')
  button.id = 'vsToggle'
  button.innerHTML = icon('clapperboard') + ' Visuals'
  button.title = 'Stage visuals and music'
  document.getElementById('settings').before(button)
  const dashboardButton = document.createElement('button')
  dashboardButton.id = 'dashboard'
  dashboardButton.innerHTML = icon('layout-grid') + '<span>Dashboard</span>'
  dashboardButton.title = 'Dashboard · Prompter, visuals and audio'
  dashboardButton.setAttribute('aria-label', 'Dashboard')
  document.getElementById('stage').before(dashboardButton)
  function showControls(on) {
    button.hidden = dashboardButton.hidden = !on
  }
  showControls(host.visualsEnabled)
  const desk = document.createElement('dialog')
  desk.id = 'visuals'
  desk.setAttribute('aria-label', 'Stage visuals')
  desk.innerHTML = panel(icon)
  document.body.append(desk)
  const $ = (name) => document.getElementById('vs' + name)
  let dashboard = false
  let promptSongs = [],
    pendingStart
  let project,
    urls,
    mixer,
    speakers,
    layout,
    selected,
    inspected,
    song = '',
    lastTitles = '',
    follow = true
  let outputs = { screens: [], target: null, audience: {} }
  let timer,
    frame,
    busy = false,
    lastSent = 0,
    initialized = false

  const clip = (id) => project.clips.find((c) => c.id === id)
  const group = () => mixer.group(selected)
  const live = () => group().layers.at(-1)
  const groups = () => project.groups.map((g) => mixer.group(g.id))
  const savedCue = (id) => project.cues.find((c) => c.song === song && c.group === id)
  const save = () => host.save(project)
  const media = mediaLibrary(host, $, choose, () => {
    musicOptions()
    save()
  })
  function updateMedia() {
    media.update(live()?.clip, group().preview?.clip, clip(inspected))
  }
  function say(text, warn = false) {
    $('Status').textContent = text
    $('Status').classList.toggle('vs-warn', warn)
  }
  const report = (e) => say(statusText(e), true)
  function check() {
    const missing = project.clips.filter((c) => !urls[c.id])
    if (missing.length)
      say(missing.length + ' missing file(s). Select a missing clip and use Relink.', true)
    else
      say(
        'Media linked locally · Click a visual to preview it. Go Live sends it to the selected group.',
      )
  }
  const pressed = (name, value) => $(name).setAttribute('aria-pressed', String(value))
  function showGain(name) {
    const fader = $('Level-' + name)
    const gain = project.levels[name]
    const db = gain > 0 ? (20 * Math.log10(gain)).toFixed(1).replace('-', '−') : '−∞'
    const value = $('Value-' + name)
    value.textContent = db
    fader.title = value.title = Math.round(gain * 100) + '% · ' + db + ' dB'
    fader.setAttribute('aria-valuetext', fader.title)
  }
  function selectGroup(id) {
    selected = id
    inspected = group().preview?.clip.id || live()?.clip.id
    refresh()
  }
  function refresh() {
    if (!initialized) return
    promptSongs = host.promptSongs()
    $('Groups').replaceChildren()
    for (const g of project.groups) {
      const b = document.createElement('button')
      b.textContent = g.name
      b.setAttribute('aria-pressed', g.id === selected)
      b.onclick = () => selectGroup(g.id)
      $('Groups').append(b)
    }
    options(
      $('Source'),
      [['', 'Off · silent videos'], ...project.groups.map((g) => [g.id, g.name])],
      project.source,
    )
    layout.update()
    inspector()
    controls()
    send()
  }
  // A connected window may still have failed to decode its copy of the media.
  const health = new Map()
  api.onPlayback((key, display, data) => {
    if (outputs.audience[key] === display) health.set(key, { ...data, at: performance.now() })
  })
  function screenStatus(screen, slot, item) {
    const state = health.get(screen.id)
    if (!state || performance.now() - state.at > 2500) return 'No response'
    const reply = state[slot]
    if (reply?.token !== item.token || reply.state === 'loading') return 'Loading'
    return reply.state === 'ready' ? '' : reply.state === 'stalled' ? 'Stalled' : 'Playback failed'
  }
  function canTake(g) {
    return (
      mixer.ready(g.preview) &&
      project.screens.every(
        (s) =>
          s.group !== g.id ||
          outputs.audience[s.id] == null ||
          !screenStatus(s, 'preview', g.preview),
      )
    )
  }
  function checkScreens() {
    $('Cut').disabled = $('Take').disabled = !canTake(group())
    const prepared = groups().filter((g) => g.preview)
    $('TakeAll').disabled = !prepared.length || !prepared.every(canTake)
    const issues = []
    let fault = false
    for (const screen of project.screens) {
      if (outputs.audience[screen.id] == null) continue
      const g = mixer.group(screen.group)
      for (const [slot, item] of [
        ['live', g.layers.at(-1)],
        ['preview', g.preview],
      ]) {
        if (!item) continue
        const issue = screenStatus(screen, slot, item)
        if (issue && issue !== 'Loading') fault = true
        if (issue) issues.push(screen.name + ' · ' + slot + ' · ' + item.clip.name + ' — ' + issue)
      }
    }
    const text = issues.join(' / ')
    const box = $('Health')
    if (box.textContent !== text) {
      box.textContent = text
      box.hidden = !text
      if (fault && !desk.open) host.warn(text)
    }
  }
  function controls() {
    updateMedia()
    const g = group()
    const preview = g.preview
    const item = live()
    const video = item?.clip.kind === 'video'
    const ready = mixer.ready(preview)
    checkScreens()
    $('PreviewName').textContent = preview?.clip.name || ''
    const linked = preview?.clip.startSong
    if (linked) {
      const title = promptSongs.find((s) => s.key === linked)?.title
      $('PreviewName').textContent =
        (title ? 'Lyrics · ' + title : 'Missing lyrics') + ' · ' + preview.clip.name
    }
    $('PreviewName').title = $('PreviewName').textContent
    $('LiveName').textContent = item?.clip.name || ''
    $('PreviewEmpty').hidden = ready
    $('PreviewEmpty').textContent = preview ? 'Loading preview…' : 'Choose a visual'
    $('LiveEmpty').hidden = !!item && !g.black && !g.ended
    $('LiveEmpty').textContent = g.black ? 'Blackout' : g.ended ? 'Ended' : 'No clip live'
    $('Black').textContent = g.black ? 'Restore' : 'Blackout'
    pressed('Black', g.black)
    const allBlack = groups().every((x) => x.black)
    $('BlackAll').textContent = allBlack ? 'Restore videos' : 'Blackout videos'
    pressed('BlackAll', allBlack)
    $('Restart').disabled = !video || g.black
    $('Stop').disabled = !item
    $('Assign').disabled = !song || !(preview || item)
    $('Unassign').disabled = !savedCue(selected)
    $('Assign').textContent = savedCue(selected) ? 'Update cue' : 'Save cue'
    $('Follow').textContent = g.manual ? 'Resume follow' : 'Follow song'
    pressed('Follow', follow && !g.manual)
    button.setAttribute(
      'aria-pressed',
      groups().some((g) => g.layers.length) || (!mixer.music?.el.paused && !!mixer.music),
    )
    for (const name of ['music', 'video', 'master']) {
      const ch = mixer.channels[name]
      const value = Math.round(project.levels[name] * 100)
      $('Level-' + name).value = value
      showGain(name)
      pressed('Mute-' + name, ch.muted)
      $('Mute-' + name).title = (ch.muted ? 'Unmute ' : 'Mute ') + name
    }
    pressed('MuteAll', mixer.channels.master.muted)
    $('MuteAll').textContent = mixer.channels.master.muted ? 'Unmute' : 'Mute all'
    speakers.update()
    $('EnableSound').hidden = !!project.source
    $('EnableSound').title =
      'Enable video sound from ' + project.groups.find((g) => g.id === selected).name
    $('Source').classList.toggle('vs-warn', !project.source)
    lastSent = 0
  }
  function inspector() {
    const c = clip(inspected)
    updateMedia()
    $('Inspector').hidden = !c
    if (!c) return
    $('Filename').textContent = c.name
    $('Filename').title = c.name
    $('LyricsLabel').hidden = $('EndLabel').hidden = $('BlackLabel').hidden = c.kind !== 'video'
    if (c.kind === 'video') {
      const lyrics = $('Lyrics')
      lyrics.replaceChildren(new Option('Off', ''))
      for (const fullShow of [false, true]) {
        const group = document.createElement('optgroup')
        group.label = fullShow ? 'Full Show' : 'Setlist'
        for (const song of promptSongs) {
          if (song.fullShow === fullShow)
            group.append(new Option(song.i + 1 + ' · ' + song.title, song.key))
        }
        if (group.childElementCount) lyrics.append(group)
      }
      if (c.startSong && !promptSongs.some((s) => s.key === c.startSong))
        lyrics.append(new Option('Missing song', c.startSong))
      lyrics.value = c.startSong || ''
    }
    $('FitLabel').hidden = c.kind === 'audio'
    $('End').value = c.ending
    $('BlackMode').value = c.blackout
    $('Fit').value = c.fit
  }
  $('Lyrics').onchange = () => {
    const c = clip(inspected)
    if (c?.kind !== 'video') return
    if ($('Lyrics').value) c.startSong = $('Lyrics').value
    else delete c.startSong
    save()
    controls()
    say(
      c.startSong
        ? 'Lyrics will start with the live video at the saved scroll speed.'
        : 'Video and lyrics start separately.',
    )
  }
  function choose(c) {
    inspected = c.id
    inspector()
    if (!urls[c.id]) return report('Missing file. Use Relink to locate ' + c.name + '.')
    if (c.kind === 'audio') {
      if (mixer.music?.clip === c && mixer.music.url === urls[c.id]) return
      if (musicInUse()) {
        mixer.prepareMusic(c)
        musicOptions()
        say('Music queued. Use Switch to change tracks.')
        return
      }
      project.music = c.id
      mixer.setMusic(c)
      musicOptions()
      save()
      say('Music loaded. Press Play in Audio to start it.')
    } else {
      mixer.cue(group(), c, true)
      say(
        'Manual preview · This clip stays ready across song changes until you go live or resume following.',
      )
    }
  }
  function musicInUse() {
    const el = mixer.music?.el
    return el && !el.ended && (!el.paused || el.currentTime > 0)
  }
  function musicOptions() {
    $('QueuedMusic').hidden = !mixer.pending
    if (mixer.pending) {
      $('SwitchMusic').textContent = 'Switch to ' + mixer.pending.clip.name
      $('SwitchMusic').title = $('SwitchMusic').textContent
    }
    options(
      $('Music'),
      [
        ['', 'Choose music…'],
        ...project.clips.filter((c) => c.kind === 'audio').map((c) => [c.id, c.name]),
      ],
      project.music,
    )
  }
  function library() {
    media.render(project.clips, urls)
    musicOptions()
    inspector()
  }
  async function files(items) {
    if (!items.length) return
    const target = project
    const added = []
    for (const item of items)
      if (!added.some((c) => c.link === item.link)) {
        added.push({
          ...item,
          id: crypto.randomUUID(),
          ending: 'loop',
          blackout: 'continue',
          fit: 'contain',
        })
      }
    const sources = await api.media('resolve', [...project.clips, ...added])
    if (target !== project) return
    Object.assign(urls, sources)
    for (const item of added) {
      if (project.clips.some((c) => c.link === item.link)) continue
      project.clips.push(item)
    }
    $('Search').value = ''
    save()
    library()
    check()
  }
  $('Add').onclick = async () => {
    try {
      await files(await api.media('pick'))
    } catch (e) {
      report(e)
    }
  }
  desk.ondragover = (e) => e.preventDefault()
  desk.ondrop = async (e) => {
    e.stopPropagation()
    e.preventDefault()
    try {
      await files(await api.dropMedia([...e.dataTransfer.files]))
    } catch (err) {
      report(err)
    }
  }
  $('Relink').onclick = async () => {
    const c = clip(inspected)
    if (mixer.music?.clip === c && musicInUse())
      return report('Switch tracks or rewind while paused before relinking this music.')
    try {
      const [file] = await api.media('pick', c.kind)
      if (!file) return
      if (file.kind !== c.kind) throw Error('Choose the same type of media.')
      Object.assign(c, file)
      Object.assign(urls, await api.media('resolve', [c]))
      library()
      save()
      check()
      choose(c)
    } catch (e) {
      report(e)
    }
  }
  $('Remove').onclick = () => {
    const c = clip(inspected)
    if (mixer.music?.clip === c && musicInUse())
      return report('Switch tracks or rewind while paused before removing this music.')
    if (groups().some((g) => g.layers.some((l) => l.clip === c)))
      return report('Stop this visual or switch to another one before removing it.')
    if (
      !window.confirm(
        'Remove ' + c.name + ' and its song cues from this show? The original file stays on disk.',
      )
    )
      return
    for (const g of groups()) if (g.preview?.clip === c) mixer.cue(g, null, true)
    if (mixer.pending?.clip === c) mixer.cancelMusic()
    if (project.music === c.id) {
      project.music = ''
      mixer.setMusic(null)
    }
    project.cues = project.cues.filter((cue) => cue.clip !== c.id)
    project.clips.splice(project.clips.indexOf(c), 1)
    delete urls[c.id]
    inspected = null
    save()
    library()
    refresh()
  }
  for (const [name, key] of [
    ['End', 'ending'],
    ['BlackMode', 'blackout'],
    ['Fit', 'fit'],
  ]) {
    $(name).onchange = () => {
      const c = clip(inspected)
      c[key] = $(name).value
      for (const g of groups())
        for (const l of [...g.layers, g.preview])
          if (l?.clip === c && c.kind === 'video') l.el.loop = c.ending === 'loop'
      save()
      send()
    }
  }
  function startLyrics(key) {
    if (!key) return
    // Several screens can start the same video. The first successful start wins.
    const start = () => {
      if (pendingStart !== start) return
      pendingStart = null
      if (!host.startSong(key))
        return report(
          'Video live. The linked song is unavailable. Choose it again under Start lyrics.',
        )
      transport(key)
    }
    pendingStart = start
    return start
  }
  function take(cut, all = false) {
    const targets = all ? groups().filter((g) => g.preview) : [group()]
    if (!targets.length || !targets.every(canTake))
      return report('Wait for the preview on each connected screen.')
    const links = new Set(targets.map((g) => g.preview.clip.startSong).filter(Boolean))
    if (links.size > 1)
      return report('These videos start different songs. Go live with one group at a time.')
    const start = startLyrics([...links][0])
    for (const g of targets)
      mixer.take(g, cut ? 0 : project.transition, g.preview.clip.startSong ? start : undefined)
    say('Live · ' + targets.map((g) => g.layers.at(-1).clip.name).join(' · '))
    send()
  }
  $('Cut').onclick = () => take(true)
  $('Take').onclick = () => take(false)
  $('TakeAll').onclick = () => take(false, true)
  $('Black').onclick = () => mixer.blackout(group(), !group().black)
  $('BlackAll').onclick = () => {
    const on = !groups().every((g) => g.black)
    for (const g of groups()) mixer.blackout(g, on)
  }
  for (const [field, key, min] of [
    ['Fade', 'fade', 0.05],
    ['Transition', 'transition', 0],
  ]) {
    $(field).onchange = () => {
      project[key] = Math.max(min, Math.min(15, +$(field).value))
      $(field).value = project[key]
      save()
    }
  }
  $('Audition').onclick = () => {
    const el = group().preview?.el
    if (!el?.play) return
    if (el.paused) mixer.play(el)
    else el.pause()
  }
  function resume(restart) {
    const item = live()
    const starting = restart || group().ended || item?.el.ended
    mixer.resume(group(), restart, starting ? startLyrics(item?.clip.startSong) : undefined)
  }
  $('Restart').onclick = () => resume(true)
  $('Stop').onclick = () => {
    mixer.stop(group())
    send()
  }
  $('Play').onclick = () => resume(false)
  $('MusicPlay').onclick = () => {
    mixer.toggleMusic()
    controls()
  }
  $('Music').onchange = () => {
    const c = clip($('Music').value)
    $('Music').value = project.music
    if (c) choose(c)
    else if (musicInUse()) say('Pause and rewind before clearing the music track.', true)
    else {
      project.music = ''
      mixer.setMusic(null)
      musicOptions()
      save()
    }
  }
  $('CancelMusic').onclick = () => {
    mixer.cancelMusic()
    musicOptions()
    say('Queued music cleared.')
  }
  $('SwitchMusic').onclick = async () => {
    $('SwitchMusic').disabled = true
    try {
      const next = await mixer.switchMusic()
      if (!next) return
      project.music = next.id
      musicOptions()
      save()
      controls()
      say('Playing · ' + next.name)
    } finally {
      $('SwitchMusic').disabled = false
    }
  }
  $('EnableSound').onclick = () => {
    $('Source').value = selected
    $('Source').onchange()
  }
  $('Source').onchange = () => {
    project.source = $('Source').value
    mixer.route()
    controls()
    save()
  }
  for (const channel of ['music', 'video', 'master']) {
    const fader = $('Level-' + channel)
    fader.oninput = () => {
      project.levels[channel] = +fader.value / 100
      showGain(channel)
      mixer.volume(channel)
      if (channel === 'master') speakers.update()
    }
    fader.onchange = save
    $('Mute-' + channel).onclick = () => {
      const ch = mixer.channels[channel]
      ch.muted = !ch.muted
      mixer.volume(channel)
      controls()
    }
  }
  $('MuteAll').onclick = () => $('Mute-master').click()
  for (const [id, get] of [
    ['CueSeek', () => group().preview],
    ['LiveSeek', live],
    ['MusicSeek', () => mixer.music],
  ]) {
    $(id).oninput = () => {
      const el = get()?.el
      if (el) el.currentTime = +$(id).value
    }
  }
  function suggest(g) {
    const c = clip(savedCue(g.id)?.clip)
    mixer.cue(g, c)
  }
  $('Follow').onclick = () => {
    if (group().manual || !follow) {
      follow = true
      group().manual = false
      suggest(group())
    } else follow = false
    controls()
  }
  function removeCue() {
    project.cues = project.cues.filter((c) => c.song !== song || c.group !== selected)
  }
  $('Unassign').onclick = () => {
    removeCue()
    save()
    controls()
    say('Song cue removed.')
  }
  $('Assign').onclick = () => {
    const item = group().preview || live()
    if (!song || !item) return
    removeCue()
    project.cues.push({ song, group: selected, clip: item.clip.id })
    group().manual = false
    follow = true
    save()
    controls()
    say('Song cue saved · ' + item.clip.name)
  }
  $('Song').onchange = () => {
    host.select(+$('Song').value)
    transport()
    if (dashboard) $('Song').blur()
  }
  for (const [id, action] of [
    ['Prev', 'prev'],
    ['Prompt', 'toggle'],
    ['Next', 'next'],
    ['Up', 'up'],
    ['Down', 'down'],
    ['Slower', 'slower'],
    ['Faster', 'faster'],
  ]) {
    $(id).onclick = () => {
      host.run(action)
      transport()
    }
  }
  $('BlankLyrics').onclick = () => {
    host.blankLyrics()
    transport()
  }
  function showDashboard(t) {
    const display = outputs.screens.find((d) => d.id === outputs.target)
    const state = !display ? 'Local' : t.black ? 'Blank' : 'Live'
    const output = $('Performer')
    output.dataset.state = state
    output.textContent = 'Lyrics · ' + state + (display ? ' · ' + display.name : '')
    output.title = output.textContent
    $('BlankLyrics').hidden = !display
    $('BlankLyrics').textContent = t.black ? 'Restore lyrics' : 'Blank lyrics'
    pressed('BlankLyrics', t.black)
    $('Running').textContent = t.playing ? 'Playing' : 'Paused'
    $('Running').classList.toggle('playing', t.playing)
    $('Now').textContent = t.titles[t.i] || 'Prompter'
    $('Speed').textContent = t.rate
    for (const name of ['Up', 'Down', 'Slower', 'Faster']) $(name).disabled = t.i < 0
    const next = t.titles[t.i + 1]
    $('Line').textContent = t.message
      ? 'To performer · ' + t.message
      : next
        ? 'Up next · ' + next
        : 'End of show'
  }
  function playIcon(node, on) {
    const type = on ? 'pause' : 'play'
    if (node.dataset.icon !== type) {
      node.dataset.icon = type
      node.innerHTML = icon(type)
    }
  }
  function transport(startedByVideo) {
    const t = host.transport()
    const titles = JSON.stringify(t.titles)
    if (titles !== lastTitles) {
      lastTitles = titles
      options(
        $('Song'),
        t.titles.map((name, i) => [String(i), name]),
        String(t.i),
      )
    }
    $('Song').value = String(t.i)
    $('Title').textContent = t.title
    if (dashboard) showDashboard(t)
    else $('Line').textContent = t.line
    $('Prev').disabled = t.i <= 0
    $('Next').disabled = t.i < 0 || t.i >= t.titles.length - 1
    $('Prompt').disabled = t.i < 0
    playIcon($('Prompt'), t.playing)
    if (t.key !== song) {
      song = t.key
      if (follow) {
        for (const g of groups()) {
          if (startedByVideo && g.layers.at(-1)?.clip.startSong === startedByVideo) continue
          suggest(g)
        }
      }
      controls()
    }
  }
  function track(item, id, slider, time, disabled = false) {
    const el = item?.el
    const playable = !!el && !!el.play && !!el.duration && isFinite(el.duration)
    $(id).disabled = $(slider).disabled = !playable || disabled
    playIcon($(id), playable && !el.paused)
    $(time).textContent = playable ? clock(Math.max(0, el.duration - el.currentTime)) : '—'
    $(slider).max = playable ? el.duration : 1
    if (!$(slider).matches(':active')) $(slider).value = playable ? el.currentTime : 0
  }
  function send() {
    if (initialized && Object.keys(outputs.audience).length) {
      lastSent = performance.now()
      api.visuals(mixer.frames(outputs.audience)).catch(report)
    }
  }
  function paint() {
    if (!desk.open) return
    frame = requestAnimationFrame(paint)
    if (!initialized) return
    const g = group()
    const area = { x: 0, y: 0, w: 16, h: 9 }
    draw($('Preview'), area, area, g.preview ? [g.preview] : [], null, 900)
    draw($('Live'), area, area, g.layers, g.dimmer, 900)
    layout.draw()
    // Post-fader peak meters, from −60 dBFS at the bottom to full scale.
    for (const key of ['music', 'video', 'master']) {
      const db = 20 * Math.log10(Math.max(0.001, mixer.peak(key)))
      $('Meter-' + key).style.height = (-db / 60) * 100 + '%'
    }
  }
  function update() {
    if (!initialized) return
    mixer.tick()
    if (performance.now() - lastSent >= 250) send()
    checkScreens()
    if (!desk.open) return
    transport()
    const g = group()
    track(g.preview, 'Audition', 'CueSeek', 'PreviewTime')
    track(live(), 'Play', 'LiveSeek', 'LiveTime', g.black)
    track(mixer.music, 'MusicPlay', 'MusicSeek', 'MusicTime')
    if (mixer.ready(g.preview) !== $('PreviewEmpty').hidden) controls()
  }
  async function start(p) {
    initialized = false
    pendingStart = null
    clearInterval(timer)
    layout?.destroy()
    speakers?.destroy()
    mixer?.destroy()
    project = validateProduction(p || newProduction())
    selected = project.groups[0].id
    inspected = null
    song = lastTitles = ''
    follow = true
    urls = await api.media('resolve', project.clips)
    mixer = createMixer(project, urls, controls, report)
    speakers = audioOutput(mixer, $, host, report)
    if (project.music) mixer.setMusic(clip(project.music))
    layout = stageLayout({
      $,
      api,
      project,
      mixer,
      options,
      save,
      report,
      selectGroup,
      selected: () => selected,
      refresh,
    })
    layout.outputs(outputs)
    $('Fade').value = project.fade
    $('Transition').value = project.transition
    $('Search').value = ''
    initialized = true
    library()
    transport()
    refresh()
    check()
    timer = setInterval(update, 100)
  }
  async function file(action) {
    if (busy) return
    busy = true
    for (const key of ['Open', 'Save', 'Pack']) $(key).disabled = true
    try {
      if (action === 'open') {
        if (mixer.music && !mixer.music.el.paused)
          throw Error('Pause the music before opening another show.')
        host.canOpen()
        if (Object.keys(outputs.audience).length)
          throw Error('Disconnect live screens in Screen layout before opening another show.')
        const data = await api.media('open')
        if (!data) return
        host.canOpen()
        host.restore(data)
        await start(data.production)
      } else {
        const snapshot = host.snapshot()
        say(action === 'pack' ? 'Packing media…' : 'Saving linked show…')
        const ok = await api.media(action, { ...snapshot, production: project })
        say(
          !ok
            ? 'Save cancelled.'
            : action === 'pack'
              ? 'Portable show exported with media.'
              : 'Linked show saved. Keep the source files on this computer.',
        )
      }
    } catch (e) {
      report(e)
    } finally {
      busy = false
      for (const key of ['Open', 'Save', 'Pack']) $(key).disabled = false
    }
  }
  $('Open').onclick = () => file('open')
  $('Pack').onclick = () => file('pack')
  $('Save').onclick = () => file('save')
  function setDashboard(on) {
    if (on === dashboard) return
    if (on && !$('Routing').hidden) $('Layout').click()
    dashboard = on
    desk.classList.toggle('dashboard', on)
    pressed('Visuals', !on)
    pressed('Dashboard', on)
    const anchor = on ? $('Down') : $('Song')
    anchor.before($('Prev'), $('Prompt'), $('Next'))
    host.dockReader(on ? $('Reader') : null)
    if (initialized && desk.open) transport()
  }
  $('Visuals').onclick = () => setDashboard(false)
  $('Dashboard').onclick = () => setDashboard(true)
  $('Close').onclick = () => desk.close()
  desk.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'closed') setDashboard(false)
  })
  async function openDesk(combined) {
    if (desk.open) return
    desk.showModal()
    setDashboard(combined)
    try {
      if (!initialized) await start(host.production)
      else {
        speakers.refresh()
        transport()
        refresh()
      }
      await api.displays()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    } catch (e) {
      report(e)
    }
  }
  button.onclick = () => openDesk(false)
  dashboardButton.onclick = () => openDesk(true)
  return {
    showControls,
    get dashboard() {
      return dashboard
    },
    get open() {
      return desk.open
    },
    get active() {
      return (
        busy ||
        !!Object.keys(outputs.audience).length ||
        (initialized && (groups().some((g) => g.layers.length) || mixer.music?.el.paused === false))
      )
    },
    close() {
      desk.close()
    },
    outputs(data) {
      for (const key of health.keys())
        if (outputs.audience[key] !== data.audience[key]) health.delete(key)
      outputs = data
      if (!initialized) return
      layout.outputs(data)
      checkScreens()
      if (data.message) say(data.message, true)
      send()
    },
  }
}

import { level, loadMedia, now, ramp, release } from './visual-feed.mjs'
import { areaFor } from './production.mjs'

export function createMixer(project, urls, changed, report) {
  const context = new AudioContext()
  const channels = {}
  for (const name of ['master', 'music', 'video']) {
    const gain = context.createGain(),
      meter = context.createAnalyser()
    gain.gain.value = project.levels[name]
    meter.fftSize = 512
    gain.connect(meter)
    // The output picker connects Master only once its local device is ready.
    if (name !== 'master') meter.connect(channels.master.gain)
    channels[name] = { gain, meter, muted: false, data: new Float32Array(meter.fftSize) }
  }
  function adjust(param, value, seconds = 0.025) {
    param.cancelScheduledValues(context.currentTime)
    param.setValueAtTime(param.value, context.currentTime)
    param.linearRampToValueAtTime(value, context.currentTime + seconds)
  }
  function volume(name) {
    const ch = channels[name]
    adjust(ch.gain.gain, ch.muted ? 0 : project.levels[name])
  }
  function peak(name) {
    const ch = channels[name]
    ch.meter.getFloatTimeDomainData(ch.data)
    let max = 0
    for (const v of ch.data) max = Math.max(max, Math.abs(v))
    return Math.min(1, max)
  }
  const groups = new Map()
  let music
  function group(id) {
    if (!groups.has(id)) groups.set(id, { id, layers: [], black: false, manual: false })
    return groups.get(id)
  }
  function layer(clip) {
    if (!urls[clip.id]) {
      report('Relink ' + clip.name + ' before playback.')
      return
    }
    const el = loadMedia(clip, urls[clip.id], report)
    return { clip, el, url: urls[clip.id], token: crypto.randomUUID() }
  }
  function sound(item, channel) {
    const gain = context.createGain()
    gain.gain.value = 0
    item.audio = context.createMediaElementSource(item.el)
    item.audio.connect(gain)
    gain.connect(channels[channel].gain)
    item.el.muted = false
    item.gain = gain
  }
  function play(el, onStarted) {
    context.resume()
    el.play().then(onStarted, (e) => {
      if (e.name !== 'AbortError') report('Playback failed. Check the media format.')
    })
  }
  // A live clip can be held behind blackout. Only fire once playback actually starts.
  function playLive(g, item) {
    play(item.el, () => {
      if (g.layers.at(-1) !== item || item.el.paused) return
      const start = item.onStarted
      item.onStarted = null
      start?.()
    })
  }
  function dispose(item) {
    if (!item) return
    item.onStarted = null
    item.audio?.disconnect()
    item.gain?.disconnect()
    release(item.el)
  }
  let pending
  function cancelMusic() {
    dispose(pending)
    pending = null
  }
  function setMusic(clip) {
    cancelMusic()
    if (music && music.clip === clip && music.url === urls[clip.id]) return
    dispose(music)
    music = clip && layer(clip)
    if (!music) return
    sound(music, 'music')
    music.gain.gain.value = 1
    music.el.loop = false
  }
  function prepareMusic(clip) {
    cancelMusic()
    pending = layer(clip)
    if (!pending) return
    sound(pending, 'music')
    pending.el.loop = false
  }
  async function switchMusic() {
    const next = pending
    if (!next) return
    // Keep the old player running until the silent replacement actually starts.
    try {
      await context.resume()
      if (next !== pending) return
      await next.el.play()
    } catch {
      if (next === pending) report('Could not start the new music. The current track is unchanged.')
      return
    }
    if (next !== pending) return
    dispose(music)
    music = next
    pending = null
    adjust(music.gain.gain, 1)
    return music.clip
  }
  function toggleMusic() {
    if (!music) return
    const el = music.el
    if (el.paused) play(el)
    else el.pause()
  }
  function cue(g, clip, manual = false) {
    if (!manual && g.manual) return
    const next = clip && layer(clip)
    dispose(g.preview)
    g.preview = next
    g.manual = manual
    if (next) {
      next.el.addEventListener(clip.kind === 'image' ? 'load' : 'loadeddata', changed, {
        once: true,
      })
    }
    changed()
  }
  function ready(item) {
    return !!item && (item.el.naturalWidth > 0 || item.el.readyState >= 2)
  }
  function route(seconds = 0.04) {
    for (const g of groups.values()) {
      const item = g.layers.at(-1)
      if (item?.gain)
        adjust(item.gain.gain, !g.black && !g.ended && project.source === g.id ? 1 : 0, seconds)
    }
  }
  function take(g, seconds, onStarted) {
    const next = g.preview
    if (!ready(next)) return false
    clearTimeout(g.pauseTimer)
    const old = g.layers.pop()
    g.layers.forEach(dispose)
    g.layers = []
    if (old) {
      old.el.onended = null
      if (old.gain) old.gain.disconnect()
      if (seconds > 0 && !g.black && !g.ended && next.url !== old.url) {
        old.fade = null
        g.layers.push(old)
      } else dispose(old)
    }
    // Changing the live source must never release a deliberate blackout.
    g.ended = g.resume = false
    g.dimmer = g.black ? ramp(0, 0, 0) : null
    g.preview = null
    g.manual = false
    next.fade = ramp(0, 1, seconds)
    g.layers.push(next)
    if (next.clip.kind === 'video') {
      next.el.pause()
      next.el.currentTime = 0
      next.onStarted = onStarted
      sound(next, 'video')
      next.el.onended = () => {
        if (next.clip.ending === 'fade' && !g.black && !g.ended) endFade(g)
        changed()
      }
      if (g.black && next.clip.blackout === 'pause') g.resume = true
      else playLive(g, next)
      if (!g.black && project.source === g.id) adjust(next.gain.gain, 1, Math.max(0.025, seconds))
    }
    changed()
    return true
  }
  function endFade(g) {
    g.ended = true
    g.dimmer = ramp(level(g.dimmer), 0, project.transition)
    const item = g.layers.at(-1)
    if (item?.gain) adjust(item.gain.gain, 0, Math.max(0.025, project.transition))
  }
  function blackout(g, on) {
    if (g.black === on) return
    g.black = on
    clearTimeout(g.pauseTimer)
    const item = g.layers.at(-1)
    const shouldPause = item?.clip.blackout === 'pause' && item.clip.kind === 'video'
    if (on && shouldPause) {
      g.resume = !item.el.paused
      g.pauseTimer = setTimeout(
        () => {
          if (g.black && g.resume) {
            item.el.pause()
            changed()
          }
        },
        1000 * Math.max(project.transition, project.source === g.id ? project.fade : 0),
      )
    } else if (!on && g.resume && item && !item.el.ended) {
      playLive(g, item)
      g.resume = false
    }
    g.dimmer = ramp(level(g.dimmer), on || g.ended ? 0 : 1, project.transition)
    if (item?.gain && project.source === g.id)
      adjust(item.gain.gain, on || g.ended ? 0 : 1, project.fade)
    changed()
  }
  function resume(g, restart = false, onStarted) {
    const item = g.layers.at(-1)
    if (!item || g.black || item.clip.kind !== 'video') return
    if (restart || g.ended || item.el.ended) {
      item.onStarted = onStarted
      item.el.currentTime = 0
      g.dimmer = null
      g.ended = false
      route()
      playLive(g, item)
    } else if (item.el.paused) playLive(g, item)
    else item.el.pause()
    changed()
  }
  function clear(id) {
    const g = groups.get(id)
    if (!g) return
    clearTimeout(g.pauseTimer)
    dispose(g.preview)
    g.layers.forEach(dispose)
    groups.delete(id)
  }
  function stop(g) {
    clearTimeout(g.pauseTimer)
    g.layers.forEach(dispose)
    g.layers = []
    g.resume = g.ended = false
    changed()
  }
  function tick() {
    for (const g of groups.values()) {
      const item = g.layers.at(-1)
      if (g.layers.length > 1 && level(item.fade) >= 1) dispose(g.layers.shift())
      if (
        item?.clip.ending === 'fade' &&
        !g.ended &&
        !g.black &&
        !item.el.paused &&
        item.el.duration - item.el.currentTime <= project.transition
      )
        endFade(g)
    }
  }
  function describe(item) {
    if (!item) return null
    return {
      token: item.token,
      clip: item.clip,
      url: item.url,
      fade: item.fade,
      time: item.el.currentTime || 0,
      playing: item.clip.kind === 'video' && !item.el.paused,
    }
  }
  function frames(routes) {
    const out = {}
    for (const screen of project.screens) {
      if (routes[screen.id] == null) continue
      const g = group(screen.group)
      out[screen.id] = {
        screen,
        area: areaFor(project, screen),
        layers: g.layers.map(describe),
        preview: describe(g.preview),
        at: now(),
        dimmer: g.dimmer,
      }
    }
    return out
  }
  function destroy() {
    cancelMusic()
    for (const id of groups.keys()) clear(id)
    dispose(music)
    context.close()
  }
  return {
    context,
    group,
    channels,
    peak,
    volume,
    route,
    setMusic,
    prepareMusic,
    switchMusic,
    cancelMusic,
    get pending() {
      return pending
    },
    toggleMusic,
    play,
    ready,
    cue,
    take,
    blackout,
    resume,
    tick,
    frames,
    stop,
    clear,
    destroy,
    get music() {
      return music
    },
  }
}

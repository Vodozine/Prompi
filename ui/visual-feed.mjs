import { placement } from './production.mjs'

export const now = () => performance.timeOrigin + performance.now()
export const ramp = (from, to, seconds) => ({ from, to, start: now(), duration: 1000 * seconds })
export function level(r, at = now()) {
  if (!r || !r.duration) return r?.to ?? 1
  return r.from + (r.to - r.from) * Math.max(0, Math.min(1, (at - r.start) / r.duration))
}

export function loadMedia(clip, url, report) {
  const el = document.createElement(clip.kind === 'image' ? 'img' : clip.kind)
  el.onerror = () => report('Cannot play ' + clip.name + '. Check the file or try another format.')
  if (clip.kind !== 'image') {
    el.preload = 'auto'
    el.muted = true
    el.playsInline = true
    el.loop = clip.ending === 'loop'
  }
  el.src = url
  return el
}
export function release(el) {
  if (!el) return
  el.onerror = el.onended = null
  el.pause?.()
  el.removeAttribute('src')
  el.load?.()
}

export function draw(canvas, screen, area, layers, dimmer, maxWidth = Infinity) {
  const ratio = Math.min(devicePixelRatio, maxWidth / Math.max(1, canvas.clientWidth))
  const w = Math.round(canvas.clientWidth * ratio),
    h = Math.round(canvas.clientHeight * ratio)
  if (!w || !h) return
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.globalAlpha = 1
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, w, h)
  for (const layer of layers) {
    const el = layer.el
    const width = el.videoWidth || el.naturalWidth,
      height = el.videoHeight || el.naturalHeight
    if (!width || !height || el.readyState < 2) continue
    const box = placement(screen, area, width, height, layer.clip.fit)
    ctx.globalAlpha = level(layer.fade)
    ctx.drawImage(el, box.x * w, box.y * h, box.w * w, box.h * h)
  }
  const darkness = 1 - level(dimmer)
  if (darkness > 0) {
    ctx.globalAlpha = darkness
    ctx.fillRect(0, 0, w, h)
  }
  ctx.globalAlpha = 1
}

// The operator owns the clocks and all sound. Display windows decode only
// their own pictures and correct drift against the operator's timestamps.
export function audience(canvas) {
  let frame
  const loaded = new Map()
  const failed = new WeakSet()
  let lastReport = '',
    sent = 0
  const progress = new WeakMap()
  function health(layer) {
    if (!layer) return null
    const { el, token } = layer
    let state = 'ready'
    if (el.error || failed.has(el)) state = 'failed'
    else if (!(el.naturalWidth || (el.videoWidth && el.readyState >= 2))) state = 'loading'
    if (layer.playing && !el.ended && state !== 'failed') {
      const previous = progress.get(el)
      if (!previous || previous.time !== el.currentTime)
        progress.set(el, { time: el.currentTime, at: performance.now() })
      else if (performance.now() - previous.at > 2000) state = 'stalled'
    } else if (!layer.playing && layer !== frame.preview) progress.delete(el)
    return { token, state }
  }
  function heartbeat() {
    const status = { live: health(frame.layers.at(-1)), preview: health(frame.preview) }
    const key = JSON.stringify(status)
    if (key === lastReport && performance.now() - sent < 500) return
    lastReport = key
    sent = performance.now()
    window.reportPlayback(status)
  }
  window.onPrompt((data) => {
    frame = data
    // Keep the preloaded decoder on Go Live. Re-cueing a failed file gets a fresh one.
    const layers = [...data.layers, data.preview].filter(Boolean)
    const wanted = new Set(layers.map((l) => l.token))
    for (const [token, el] of loaded)
      if (!wanted.has(token)) {
        release(el)
        loaded.delete(token)
      }
    for (const layer of layers) {
      const { clip, url, token } = layer
      if (!loaded.has(token)) loaded.set(token, loadMedia(clip, url, console.error))
      const el = loaded.get(token)
      layer.el = el
      if (clip.kind !== 'video') continue
      el.loop = clip.ending === 'loop'
      let target = layer.time + (layer.playing ? Math.max(0, now() - data.at) / 1000 : 0)
      if (el.loop && el.duration) target %= el.duration
      if (el.readyState && !el.seeking) {
        const diff = target - el.currentTime
        if (Math.abs(diff) > (layer.playing ? 0.12 : 0.012)) el.currentTime = target
        el.playbackRate = layer.playing && Math.abs(diff) > 0.025 ? 1 + Math.sign(diff) * 0.04 : 1
      }
      if (layer.playing && el.paused && !failed.has(el))
        el.play().catch((e) => {
          if (e.name !== 'AbortError') failed.add(el)
        })
      if (!layer.playing && !el.paused) el.pause()
    }
  })
  function paint() {
    if (frame) {
      draw(canvas, frame.screen, frame.area, frame.layers, frame.dimmer)
      heartbeat()
    }
    requestAnimationFrame(paint)
  }
  paint()
}

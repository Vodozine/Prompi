import { createReader } from './reader.mjs'
import { displayedLine, stepDuration } from './model.mjs'

const root = document.getElementById('reader')
const reader = createReader(root)
const bubble = document.getElementById('bubble')
let prefs, clock, frame, script

function fitBubble() {
  if (bubble.hidden || !prefs) return
  // Keep the message at the edge farthest from the reading line.
  bubble.classList.toggle('above', prefs.guide >= 50)
  bubble.style.fontSize = ''
  let size = parseFloat(getComputedStyle(bubble).fontSize)
  while (bubble.offsetHeight > root.clientHeight * 0.28 && size > 12) {
    size = Math.floor(size * 0.9)
    bubble.style.fontSize = size + 'px'
  }
}

function layout() {
  if (!prefs) return
  reader.layout({ ...prefs, size: (prefs.size * root.clientHeight) / 800 })
  fitBubble()
  paint()
}

function paint() {
  cancelAnimationFrame(frame)
  if (!clock || clock.black) return
  const now = performance.timeOrigin + performance.now()
  const elapsed = Math.max(0, now - clock.at)
  const target = Math.min(reader.end, clock.position + (elapsed * clock.rate) / 60000)
  reader.paint(displayedLine(target, clock.steps, now))
  const last = clock.steps.at(-1)
  if ((clock.rate && target < reader.end) || (last && now < last.at + stepDuration))
    frame = requestAnimationFrame(paint)
}

window.onPrompt((data) => {
  clock = data.clock
  root.style.visibility = clock.black ? 'hidden' : 'visible'
  const message = clock.black ? '' : data.message
  if (bubble.textContent !== message) {
    bubble.textContent = message
    bubble.hidden = !message
    if (!data.prefs) fitBubble()
  }
  if (data.script) script = data.script
  if ('cuts' in data) script.cuts = data.cuts
  if (data.script || 'cuts' in data) reader.script(script)
  if (data.prefs) {
    prefs = data.prefs
    layout()
  } else paint()
})
new ResizeObserver(layout).observe(root)
document.fonts.addEventListener('loadingdone', layout)

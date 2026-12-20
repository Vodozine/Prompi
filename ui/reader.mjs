import { clamp, lines, pdfSteps } from './model.mjs'
import { pageSlices } from './chapters.mjs'

// Apply the optical correction once, after laying out the complete picture.
export function orientationTransform({ mirror, flip }) {
  if (mirror && flip) return 'rotate(180deg)'
  if (mirror) return 'scaleX(-1)'
  if (flip) return 'scaleY(-1)'
  return ''
}

// Windows of different sizes share a fractional script line, never a pixel offset.
export function createReader(root) {
  const feed = root.querySelector('#feed')
  const lyrics = root.querySelector('#lyrics')
  const guide = root.querySelector('#guide')
  let offsets = [0]
  let pageSteps = 0,
    stepHeight = 0

  function script(text, pages, cuts) {
    lyrics.replaceChildren()
    pageSteps = pages ? pdfSteps(pages) : 0
    lyrics.classList.toggle('pages', !!pages)
    if (pages) {
      for (const [i, page] of pageSlices(pages, cuts).entries()) {
        const img = new Image(page.width, page.height)
        img.alt = 'Page ' + (i + 1)
        img.draggable = false
        // Reserve the full scroll distance without decoding a whole songbook at once.
        img.style.aspectRatio = page.width + ' / ' + page.height
        if (i > 1) img.loading = 'lazy'
        img.src = page.src
        if (page.top > 0 || page.bottom < 1) {
          const clip = document.createElement('section')
          clip.style.overflow = 'hidden'
          clip.style.aspectRatio = page.width + ' / ' + page.height * (page.bottom - page.top)
          img.style.transform = 'translateY(' + -page.top * 100 + '%)'
          clip.append(img)
          lyrics.append(clip)
        } else lyrics.append(img)
      }
      return
    }
    if (text == null) return
    for (const value of lines(text)) {
      const line = document.createElement('div')
      const cue = value.trim().match(/^\[(.+)\]$/)
      if (cue) line.className = 'cue'
      line.textContent = cue ? cue[1] : value
      lyrics.append(line)
    }
  }

  function layout(prefs) {
    root.style.setProperty('--font', prefs.size + 'px')
    root.style.setProperty('--guide', prefs.guide + '%')
    lyrics.style.textAlign = prefs.centered ? 'center' : 'left'
    lyrics.classList.toggle('centered', prefs.centered)
    feed.style.transform = orientationTransform(prefs)
    feed.style.scale = prefs.safeArea ? String(1 - prefs.safeArea / 50) : ''
    guide.hidden = !prefs.showGuide || !lyrics.childElementCount
    guide.classList.toggle('arrows', prefs.arrowsOnly || prefs.arrows)
    guide.dataset.border = prefs.arrowsOnly ? 'none' : prefs.border
    guide.style.setProperty('--arrow-color', prefs.arrowColor)
    guide.style.setProperty('--arrow-size', prefs.arrowSize + 'px')
    guide.style.setProperty('--tint', prefs.guideColor)
    guide.style.setProperty(
      '--fill',
      (!prefs.arrowsOnly && prefs.highlight ? prefs.intensity : 0) + '%',
    )
    guide.style.setProperty('--stroke', prefs.thickness + 'px')
    guide.style.setProperty('--band', prefs.bandHeight / 100)
    lyrics.classList.toggle('night', !!pageSteps && prefs.darkPaper)
    if (pageSteps) {
      // Screen-space bounds include the safe-area scale. Scroll in layout pixels.
      stepHeight = lyrics.offsetHeight / pageSteps
      guide.style.height = 'calc(' + stepHeight + 'px * var(--band))'
      return
    }
    guide.style.height = ''
    offsets = [...lyrics.children].map((el) => el.offsetTop)
    offsets.push(lyrics.offsetHeight)
  }

  function paint(position) {
    if (pageSteps) {
      const step = clamp(position, 0, pageSteps)
      lyrics.style.transform = 'translateY(' + -step * stepHeight + 'px)'
      return step
    }
    const line = clamp(position, 0, offsets.length - 1)
    const i = Math.floor(line)
    const y = offsets[i] + (line - i) * ((offsets[i + 1] ?? offsets[i]) - offsets[i])
    lyrics.style.transform = 'translateY(calc(-.755em - ' + y + 'px))'
    return line
  }

  return {
    script,
    layout,
    paint,
    get end() {
      return pageSteps || offsets.length - 1
    },
  }
}

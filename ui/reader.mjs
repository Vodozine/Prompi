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
  const pageBands = new Map()
  let pageSteps = 0,
    stepHeight = 0

  function appendPages(container, pages, cuts) {
    for (const [i, page] of pageSlices(pages, cuts).entries()) {
      const img = new Image(page.width, page.height)
      img.alt = 'Page ' + (i + 1)
      img.draggable = false
      // Reserve the full scroll distance without decoding a whole songbook at once.
      img.style.aspectRatio = page.width + ' / ' + page.height
      if (i > 1 || container !== lyrics) img.loading = 'lazy'
      img.src = page.src
      if (page.top > 0 || page.bottom < 1) {
        const clip = document.createElement('section')
        clip.style.overflow = 'hidden'
        clip.style.aspectRatio = page.width + ' / ' + page.height * (page.bottom - page.top)
        img.style.transform = 'translateY(' + -page.top * 100 + '%)'
        clip.append(img)
        container.append(clip)
      } else container.append(img)
    }
  }

  function appendLine(value, title) {
    const line = document.createElement('div')
    const cue = value.trim().match(/^\[(.+)\]$/)
    if (title) line.className = 'cue songTitle'
    else if (cue) line.className = 'cue'
    line.textContent = title ?? (cue ? cue[1] : value)
    lyrics.append(line)
  }

  function appendText(text, titles) {
    if (text == null) return
    for (const [i, value] of lines(text).entries()) appendLine(value, titles?.get(i))
  }

  function script({ text, pages, cuts, titles, sequence }) {
    lyrics.replaceChildren()
    pageBands.clear()
    pageSteps = pages ? pdfSteps(pages) : 0
    lyrics.classList.toggle('pages', !!pages)
    if (pages) return appendPages(lyrics, pages, cuts)
    if (!sequence) return appendText(text, titles && new Map(titles))
    for (const [i, song] of sequence.entries()) {
      if (i) appendLine('', song.title)
      if (!song.pages) {
        appendText(song.text)
        continue
      }
      const strip = document.createElement('article')
      strip.className = 'pages'
      strip.dataset.steps = pdfSteps(song.pages)
      if (song.image) strip.dataset.image = 'true'
      appendPages(strip, song.pages, song.cuts)
      lyrics.append(strip)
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
    // Use the same logical steps on both screens, measuring wrapped lines
    // and page strips locally. No DOM swap or scroll reset at song boundaries.
    offsets = []
    pageBands.clear()
    const center = prefs.size * 0.755
    for (const strip of lyrics.querySelectorAll('.pages'))
      strip.classList.toggle('night', strip.dataset.image ? prefs.invertImage : prefs.darkPaper)
    for (const node of lyrics.children) {
      const top = node.offsetTop
      const count = Number(node.dataset.steps)
      if (!count) {
        offsets.push(top + center)
        continue
      }
      const height = node.offsetHeight / count
      for (let i = 0; i < count; i++) {
        pageBands.set(offsets.length, height)
        offsets.push(top + i * height)
      }
    }
    offsets.push(lyrics.offsetHeight + (pageBands.has(offsets.length - 1) ? 0 : center))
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
    if (pageBands.size) {
      const height = pageBands.get(Math.min(i, offsets.length - 2))
      guide.style.height = height ? 'calc(' + height + 'px * var(--band))' : ''
    }
    lyrics.style.transform = 'translateY(' + -y + 'px)'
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

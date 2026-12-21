import { chapterAt, chaptersFor, sectionsFor } from './chapters.mjs'
import { inPageView, lines, songLength } from './model.mjs'

export function songChapter(song) {
  return inPageView(song)
    ? chaptersFor(song)[0]
    : { title: song.title, start: 0, length: songLength(song) }
}

// This list always reads the applied script. A private draft has its own outline.
export function setupSongJump({
  context,
  cue,
  clock,
  reorder,
  enableOrdering,
  sectionActions,
  icon,
}) {
  const panel = document.getElementById('songJump')
  const rows = document.getElementById('jumpRows')
  const view = document.getElementById('jumpView')
  const title = document.getElementById('jumpTitle')
  let entries, current, chapter, anchor, lyrics, speed, parts, playingPart
  const move = (from, to) => reorder(chapter, from, to)
  enableOrdering(rows, move, '.jumpPart')
  function place() {
    const rect = anchor.getBoundingClientRect()
    panel.style.width = anchor.classList.contains('track') ? rect.width + 'px' : ''
    const below = innerHeight - rect.bottom - 14
    const above = rect.top - 14
    const up = below < 290 && above > below
    panel.style.maxHeight = Math.max(180, up ? above : below) + 'px'
    panel.style.top = up ? 'auto' : rect.bottom + 6 + 'px'
    panel.style.bottom = up ? innerHeight - rect.top + 6 + 'px' : 'auto'
    panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) + 'px'
  }
  function build() {
    const { song, activeChapter } = context()
    chapter = activeChapter || songChapter(song)
    speed = song.speed
    const pages = inPageView(song)
    const text = pages ? [] : lines(song.text)
    parts = sectionsFor(song, chapter)
    playingPart = null
    view.hidden = pages
    view.textContent = lyrics ? 'Sections' : 'All lyrics'
    title.textContent = chapter.title
    entries = []
    const fragment = document.createDocumentFragment()
    function add(parent, start, name, preview, lyric = false) {
      const button = document.createElement('button')
      button.className = lyric ? 'jumpLyric' : 'jumpSection'
      const label = document.createElement('span')
      label.textContent = name
      if (preview) {
        const line = document.createElement('small')
        line.textContent = preview
        label.append(line)
      }
      const time = document.createElement('time')
      time.textContent = clock((60 * (start - chapter.start)) / speed)
      button.append(label, time)
      button.onclick = () => cue(start)
      parent.append(button)
      entries.push({ start, button })
    }
    if (!parts.length || parts[0].start > chapter.start) add(fragment, chapter.start, 'Song start')
    for (const [i, part] of parts.entries()) {
      const block = document.createElement('div')
      const head = document.createElement('div')
      block.className = 'jumpPart'
      head.className = 'jumpHead'
      block.append(head)
      fragment.append(block)
      if (parts.length > 1) {
        head.draggable = true
        head.innerHTML = icon('grip-vertical')
        head.title = 'Drag to reorder'
      }
      const begin = part.start + Number(!!part.marked)
      const end = part.start + part.length
      const preview = !pages && !lyrics && text.slice(begin, end).find((s) => s.trim())
      add(head, part.start, part.title, preview)
      if (parts.length > 1) sectionActions(head, parts, i, () => playingPart, move)
      if (lyrics && !pages) {
        for (let j = begin; j < end; j++) if (text[j].trim()) add(block, j, text[j], null, true)
      }
    }
    rows.replaceChildren(fragment)
    current = null
  }
  function refresh(line = context().line) {
    if (!panel.matches(':popover-open')) return
    build()
    if (anchor.classList.contains('track'))
      anchor = document.querySelector(
        context().activeChapter ? '#chapters .active' : '#timeline .active',
      )
    place()
    track(line)
  }
  function track(line) {
    if (!panel.matches(':popover-open')) return
    const { song, activeChapter } = context()
    if ((activeChapter && chapter !== activeChapter) || speed !== song.speed) {
      return refresh(line)
    }
    const part = chapterAt(parts, line)
    if (part !== playingPart) {
      playingPart = part
      rows.querySelectorAll('[title="Play next"]').forEach((button, i) => {
        button.disabled = i === part || i === part + 1
      })
    }
    const next = entries[chapterAt(entries, line)]?.button
    if (next === current) return
    current?.removeAttribute('aria-current')
    current = next
    current?.setAttribute('aria-current', 'true')
    if (!rows.matches(':hover,:focus-within')) current?.scrollIntoView({ block: 'nearest' })
  }
  function positionList() {
    if (!panel.matches(':popover-open')) return
    place()
    track(context().line)
    current?.scrollIntoView({ block: 'nearest' })
  }
  view.onclick = () => {
    lyrics = !lyrics
    build()
    positionList()
  }
  panel.addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open') {
      const source = e.source || document.getElementById('current')
      anchor = source.closest('.track') || source
      lyrics = false
      build()
      requestAnimationFrame(positionList)
    }
  })
  panel.ontoggle = () => {
    if (!panel.matches(':popover-open')) {
      rows.replaceChildren()
      entries = current = anchor = chapter = null
    }
  }
  window.addEventListener('resize', () => panel.hidePopover())
  function attach(button, on = true) {
    button.popoverTargetElement = on ? panel : null
    button.classList.toggle('jumpable', on)
    if (on) button.title = 'Show song sections and lyrics'
  }
  return {
    attach,
    refresh,
    track: (line) => {
      if (entries) track(line)
    },
    close: () => panel.hidePopover(),
  }
}

import { inPageView, lines, pdfSteps, move } from './model.mjs'

// Titles in text scripts travel with their lyrics. Ordinary [Verse] and
// [Chorus] cues stay inside the song. An unmarked opening is still movable.
export const heading = /^#\s+(.+)$/
export function showTextForReader(text) {
  return lines(text)
    .map((row) => row.replace(heading, '[$1]'))
    .join('\n')
}

export function chaptersFor(show) {
  if (!show) return []
  if (inPageView(show)) {
    const chapters = []
    for (const part of pageParts(show)) {
      if (part.cut.title)
        chapters.push({
          id: chapters.length,
          title: part.cut.title,
          start: part.start,
          length: 0,
          parts: [],
        })
      const chapter = chapters.at(-1)
      chapter.parts.push(part)
      chapter.length += part.length
    }
    return chapters
  }
  const rows = lines(show.text)
  const chapters = []
  for (const [start, row] of rows.entries()) {
    const title = row.match(heading)?.[1].trim()
    if (!title && start) continue
    chapters.push({ id: chapters.length, title: title || show.title, start, marked: !!title })
  }
  for (const [i, chapter] of chapters.entries())
    chapter.length = (chapters[i + 1]?.start ?? rows.length) - chapter.start
  return chapters
}

export const chapterAt = (chapters, position) =>
  chapters.findLastIndex((chapter) => chapter.start <= position + 1e-8)

export function moveChapter(show, from, to, position) {
  const chapters = chaptersFor(show)
  const current = chapters[chapterAt(chapters, position)]
  if (!move(chapters, from, to)) return position
  let next = position - current.start
  if (inPageView(show)) {
    show.pageChapters = chapters.flatMap((chapter) => chapter.parts.map((part) => part.cut))
    for (const chapter of chapters) {
      if (chapter === current) break
      next += chapter.length
    }
  } else {
    const rows = lines(show.text)
    const result = []
    for (const chapter of chapters) {
      const { start, length, title, marked } = chapter
      if (!marked && result.length) result.push('# ' + title)
      if (chapter === current) next += result.length
      for (let i = start; i < start + length; i++) result.push(rows[i])
    }
    show.text = result.join('\n')
  }
  return next
}

function pageParts(song) {
  const cuts = song.pageChapters ?? [{ title: song.title, source: 0 }]
  const ends = cutEnds(cuts, pdfSteps(song.pages))
  let start = 0
  return cuts.map((cut) => {
    const length = ends.get(cut.source) - cut.source
    const part = { cut, start, length }
    start += length
    return part
  })
}

// Chapter and section boundaries can coincide. Each stored cut still points
// at one unique position in the original page strip, even after reordering.
export function markPage(song, position, key, title) {
  const parts = pageParts(song)
  const i = chapterAt(parts, position)
  const { start, length, cut } = parts[i]
  const offset = position - start
  const cuts = parts.map((part) => part.cut)
  if (offset < 1e-6) cuts[i] = { ...cut, [key]: title }
  else if (length - offset < 1e-6) return false
  else cuts.splice(i + 1, 0, { source: cut.source + offset, [key]: title })
  song.pageChapters = cuts
  return true
}

export const cue = /^\[(.+)\]$/
export function sectionsFor(song, chapter) {
  if (inPageView(song)) {
    return chapter.parts.map(({ cut, start, length }, id) => ({
      id,
      start,
      length,
      title: cut.section || 'Opening',
      cut,
    }))
  }
  const rows = lines(song.text)
  const end = chapter.start + chapter.length
  const sections = []
  for (let i = chapter.start + Number(!!chapter.marked); i < end; i++) {
    const row = rows[i].trim()
    const label = row.match(cue)?.[1].trim()
    if (!label && (sections.length || !row)) continue
    sections.push({ id: sections.length, start: i, title: label || 'Opening', marked: !!label })
  }
  for (const [i, section] of sections.entries()) {
    section.length = (sections[i + 1]?.start ?? end) - section.start
  }
  return sections
}

export function moveSection(song, chapter, from, to, position) {
  const sections = sectionsFor(song, chapter)
  const current = sections[chapterAt(sections, position)]
  const start = sections[0]?.start
  const end = chapter.start + chapter.length
  if (!move(sections, from, to)) return position
  let next = position
  if (inPageView(song)) {
    // The chapter name belongs to its first slot, not to the verse moved out of it.
    const cuts = song.pageChapters.slice()
    const first = cuts.indexOf(chapter.parts[0].cut)
    let cursor = start
    for (const [i, part] of sections.entries()) {
      const cut = { source: part.cut.source, section: part.title }
      if (!i) cut.title = chapter.title
      cuts[first + i] = cut
      if (part === current && position < end) next = cursor + position - part.start
      cursor += part.length
    }
    song.pageChapters = cuts
    return next
  }
  const rows = lines(song.text)
  const result = rows.slice(0, start)
  // Keep blank separators between sections when the last verse moves up.
  const gaps = []
  for (const part of sections) {
    let stop = part.start + part.length
    while (stop > part.start && !rows[stop - 1].trim()) stop--
    gaps[part.id] = rows.slice(stop, part.start + part.length)
    part.length = stop - part.start
  }
  for (const [i, part] of sections.entries()) {
    if (i && !part.marked) result.push('[Opening]')
    if (current === part && position < end)
      next = result.length + Math.min(position - part.start, part.length + gaps[i].length - 0.001)
    for (let j = part.start; j < part.start + part.length; j++) result.push(rows[j])
    for (const gap of gaps[i]) result.push(gap)
  }
  if (position >= end) next += result.length - end
  song.text = result.concat(rows.slice(end)).join('\n')
  return next
}

// Page cuts use coordinates in the original strip. Only the order of the
// cuts changes, so moving a chapter never re-encodes a scan.
function cutEnds(cuts, end) {
  const points = cuts.map((cut) => cut.source).sort((a, b) => a - b)
  return new Map(points.map((point, i) => [point, points[i + 1] ?? end]))
}

export function pageSlices(pages, cuts) {
  if (!cuts?.some((cut, i) => i && cut.source < cuts[i - 1].source)) return pages
  const end = pdfSteps(pages)
  const ends = cutEnds(cuts, end)
  const ratio = end / pages.reduce((sum, p) => sum + p.height / p.width, 0)
  const slices = []
  let cut = 0
  const sorted = [...cuts].sort((a, b) => a.source - b.source)
  const parts = new Map(cuts.map((c) => [c.source, []]))
  let start = 0
  for (const page of pages) {
    const length = (ratio * page.height) / page.width
    const finish = start + length
    while (cut < sorted.length) {
      const { source } = sorted[cut]
      const stop = ends.get(source)
      const top = source <= start + 1e-8 ? 0 : (source - start) / length
      const bottom = stop >= finish - 1e-8 ? 1 : (stop - start) / length
      if (bottom - top > 1e-8) parts.get(source).push({ ...page, top, bottom })
      if (stop > finish) break
      cut++
    }
    start = finish
  }
  for (const { source } of cuts) slices.push(...parts.get(source))
  return slices
}

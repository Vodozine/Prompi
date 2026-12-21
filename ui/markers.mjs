import { heading, cue } from './chapters.mjs'
import { clamp, editedPosition } from './model.mjs'
const names = [
  'Song',
  'Verse',
  'Chorus',
  'Bridge',
  'Intro',
  'Pre-chorus',
  'Solo',
  'Outro',
  'Custom',
  'Remove',
]

// Textarea offsets are UTF-16 indices in the untrimmed, LF-normalized draft.
export function markerEdit(text, offset, kind) {
  let start = offset ? text.lastIndexOf('\n', offset - 1) + 1 : 0
  let end = text.indexOf('\n', offset)
  if (end < 0) end = text.length
  const row = text.slice(start, end).trim()
  const title = row.match(heading)?.[1]
  const label = row.match(cue)?.[1]
  if (kind === 'Remove') {
    if (title) return { start, end, value: title }
    if (!label) return null
    return { start, end: Math.min(end + 1, text.length), value: '' }
  }
  if (kind === 'Song') {
    const name = title || label || row || 'New song'
    return { start, end, value: '# ' + name, select: name }
  }
  const custom = kind === 'Custom'
  let name = custom ? label || 'Section' : kind
  if (kind === 'Verse') {
    const before = title ? [] : text.slice(0, start).split('\n')
    let highest = 0
    let count = 0
    for (let i = before.length - 1; i >= 0 && !heading.test(before[i]); i--) {
      const verse = before[i].trim().match(/^\[Verse(?:\s+(\d+))?\]$/i)
      if (!verse) continue
      count++
      highest = Math.max(highest, Number(verse[1] || 0))
    }
    name += ' ' + (Math.max(highest, count) + 1)
  }
  // Convert a matching standalone label, including a half-typed "(bridge".
  // Never replace lyrics when adding a cue.
  const plain = row
    .replace(/^[[(]\s*/, '')
    .replace(/[\]):]$/, '')
    .trim()
  const same = plain.toLowerCase() === kind.toLowerCase()
  let value = '[' + name + ']'
  if (kind === 'Verse' && /^verse\s+\d+$/i.test(plain))
    return { start, end, value: '[Verse ' + plain.match(/\d+$/)[0] + ']' }
  if (title) {
    start = end
    value = '\n' + value
  } else if (row && !label && !same) {
    end = start
    value += '\n'
  }
  return { start, end, value, select: custom ? name : undefined }
}

export function draftMarkers(text) {
  const markers = []
  let start = 0
  let song = 0
  for (const [line, row] of text.split('\n').entries()) {
    const title = row.match(heading)?.[1].trim()
    const name = title || row.trim().match(cue)?.[1].trim()
    if (title) song++
    if (name)
      markers.push({
        start,
        length: row.length,
        name,
        song: !!title,
        line,
        group: title ? 'songs' : String(song),
      })
    start += row.length + 1
  }
  return markers
}

// A changed song's markers form a private navigation list. Keep the offsets
// in the draft, even if headings and repeated choruses have moved.
export function changedMarkers(applied, draft) {
  function groups(text) {
    const result = [[]]
    for (const marker of draftMarkers(text)) {
      if (marker.song) result.push([])
      result.at(-1).push(marker)
    }
    return result
  }
  const original = groups(applied)
  return groups(draft).flatMap((group, i) => {
    const previous = original[i]
    if (
      previous?.length === group.length &&
      group.every((item, j) => item.name === previous[j].name)
    )
      return []
    return group
  })
}

// Move marked blocks without normalizing a draft's whitespace. Keep the blank
// separators at each slot, including the final newline of an imported file.
export function moveDraft(text, group, from, to) {
  const markers = draftMarkers(text)
  const peers = markers.filter((m) => m.group === group)
  if (!peers[from] || !peers[to] || from === to) return
  const lines = text.split('\n')
  const order = lines.map((_, i) => i)
  const first = Math.min(from, to)
  const last = Math.max(from, to)
  const start = peers[first].line
  const end =
    peers[last + 1]?.line ??
    markers.find((m) => m.song && m.line > peers[last].line)?.line ??
    lines.length
  const gaps = []
  const blocks = []
  for (let i = first; i <= last; i++) {
    const a = peers[i].line
    const b = i === last ? end : peers[i + 1].line
    let stop = b
    while (stop > a && !lines[stop - 1].trim()) stop--
    blocks.push(order.slice(a, stop))
    gaps.push(order.slice(stop, b))
  }
  blocks.splice(to - first, 0, blocks.splice(from - first, 1)[0])
  let cursor = start
  for (const [i, block] of blocks.entries()) {
    for (const line of block) order[cursor++] = line
    for (const line of gaps[i]) order[cursor++] = line
  }
  const result = order.map((line) => lines[line]).join('\n')
  return { order, result }
}

export function selectInEditor(textarea, start, length, focus = true) {
  if (focus) textarea.focus({ preventScroll: true })
  textarea.setSelectionRange(start, start + length)
  // Include wrapped lines when centering an offscreen selection.
  const measure = document.createElement('div')
  const style = getComputedStyle(textarea)
  Object.assign(measure.style, {
    position: 'fixed',
    visibility: 'hidden',
    top: '0',
    width: textarea.clientWidth + 'px',
    padding: style.padding,
    font: style.font,
    letterSpacing: style.letterSpacing,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  })
  measure.textContent = textarea.value.slice(0, start)
  const target = document.createElement('span')
  target.textContent = '\u200b'
  measure.append(target)
  document.body.append(measure)
  const scroll = target.offsetTop - textarea.clientHeight / 3
  measure.remove()
  requestAnimationFrame(() => {
    textarea.scrollTop = scroll
  })
}

function editorLayout($, save) {
  const body = $('editorBody')
  const handle = $('outlineSizer')
  const panel = $('outlinePanel')
  const layout = { size: 17, width: 0, hidden: false, folded: false }
  function draw() {
    body.style.setProperty('--editor-size', layout.size + 'px')
    body.style.setProperty('--outline-width', layout.width ? layout.width + 'px' : '24%')
    body.classList.toggle('outlineHidden', layout.hidden)
    $('outlineToggle').setAttribute('aria-expanded', !layout.hidden)
    $('showPanel').classList.toggle('scriptFolded', layout.folded)
    $('scriptToggle').setAttribute('aria-expanded', !layout.folded)
    $('resetScriptSize').textContent = layout.size + ' px'
    $('shrinkScript').disabled = layout.size <= 13
    $('growScript').disabled = layout.size >= 36
  }
  function restoreLayout(data) {
    layout.size = clamp(Number(data?.size) || 17, 13, 36)
    layout.width = Math.max(0, Number(data?.width) || 0)
    layout.hidden = data?.hidden === true
    layout.folded = data?.folded === true
    draw()
  }
  function change(patch) {
    restoreLayout({ ...layout, ...patch })
    save()
  }
  $('outlineToggle').onclick = () => change({ hidden: !layout.hidden })
  $('scriptToggle').onclick = () => change({ folded: !layout.folded })
  $('shrinkScript').onclick = () => change({ size: layout.size - 1 })
  $('growScript').onclick = () => change({ size: layout.size + 1 })
  $('resetScriptSize').onclick = () => change({ size: 17 })
  const limit = () => Math.min((body.clientWidth - 36) / 2, body.clientWidth - 597)
  function resize(width) {
    layout.width = Math.round(clamp(width, 200, limit()))
    draw()
  }
  handle.onpointerdown = (e) => {
    if (e.button === 0) handle.setPointerCapture(e.pointerId)
  }
  handle.onpointermove = (e) => {
    if (handle.hasPointerCapture(e.pointerId))
      resize(e.clientX - panel.getBoundingClientRect().left - handle.offsetWidth / 2)
  }
  handle.onlostpointercapture = save
  handle.ondblclick = () => change({ width: 0 })
  handle.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    resize(panel.offsetWidth + (e.key === 'ArrowLeft' ? -20 : 20))
    save()
  }
  new ResizeObserver(() => {
    if (!panel.offsetWidth) return
    handle.setAttribute('aria-valuemin', 200)
    handle.setAttribute('aria-valuemax', Math.round(limit()))
    handle.setAttribute('aria-valuenow', panel.offsetWidth)
  }).observe(panel)
  draw()
  return {
    layout,
    restoreLayout,
    revealScript() {
      if (layout.folded && !$('scriptDialog').matches(':modal')) change({ folded: false })
    },
  }
}

export function setupEditor(enableOrdering, icon, save) {
  const $ = (id) => document.getElementById(id)
  const text = $('showText')
  const dialog = $('scriptDialog')
  const menu = $('markerMenu')
  const outline = $('scriptOutline')
  const search = $('scriptSearch')
  const tools = $('markerTools')
  const title = $('editorTitle')
  title.oninput = () => {
    $('showTitle').value = title.value
    $('showTitle').dispatchEvent(new Event('input'))
  }
  let markers = []
  let last
  let timer
  let draft, moves
  enableOrdering(
    outline,
    (from, to, rows) => {
      const group = rows[from].dataset.group
      const before = text.value
      if (before !== draft) return refresh()
      const change = moveDraft(before, group, from, to)
      if (!change || before === change.result) return
      text.focus({ preventScroll: true })
      text.select()
      if (!document.execCommand('insertText', false, change.result)) return
      // Map the line actually playing at Apply time, even for identical choruses.
      const prior = moves?.result === before ? moves : null
      moves = {
        base: prior?.base ?? before,
        result: text.value,
        order: prior ? change.order.map((i) => prior.order[i]) : change.order,
      }
      refresh()
      const item = markers.filter((m) => m.group === group)[to]
      selectInEditor(text, item.start, item.length)
      highlight()
    },
    '.outlineSong,.outlinePart',
  )
  function highlight() {
    const position = text.selectionStart
    const index = markers.findLastIndex((item) => item.start <= position)
    const button = outline.children[index]
    if (button === last) return
    last?.removeAttribute('aria-current')
    button?.setAttribute('aria-current', 'true')
    if (!outline.matches(':hover')) button?.scrollIntoView({ block: 'nearest' })
    last = button
  }
  function refresh() {
    clearTimeout(timer)
    if (!dialog.matches(':modal')) return
    draft = text.value
    markers = draftMarkers(draft)
    $('outlineCount').textContent = markers.length
    const fragment = document.createDocumentFragment()
    let song = 0
    for (const item of markers) {
      const b = document.createElement('button')
      b.className = item.song ? 'outlineSong' : 'outlinePart'
      b.draggable = true
      b.dataset.group = item.group
      b.innerHTML = icon('grip-vertical')
      b.append(item.name)
      if (item.song) b.dataset.number = String(++song).padStart(2, '0')
      b.title = item.name + (item.song ? ' · Drag to move song' : ' · Drag within this song')
      b.onclick = () => selectInEditor(text, item.start, item.length)
      fragment.append(b)
    }
    outline.replaceChildren(fragment)
    highlight()
  }
  text.addEventListener('input', () => {
    clearTimeout(timer)
    if (dialog.matches(':modal')) timer = setTimeout(refresh, 140)
  })
  text.addEventListener('selectionchange', () => {
    if (dialog.matches(':modal')) highlight()
  })
  $('expandScript').onclick = () => {
    // Keep the same textarea mounted so Chromium retains its undo stack.
    title.value = $('showTitle').value
    dialog.open = false
    dialog.showModal()
    refresh()
    selectInEditor(text, text.selectionStart, text.selectionEnd - text.selectionStart)
  }
  $('closeScript').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.matches(':modal')) return
    clearTimeout(timer)
    menu.hidePopover()
    dialog.open = true
    outline.replaceChildren()
    draft = null
    markers = []
    last = null
    selectInEditor(text, text.selectionStart, text.selectionEnd - text.selectionStart, false)
    $('expandScript').blur()
  }
  const find = (back = false) => {
    if (!search.value) return search.focus()
    const needle = search.value.toLowerCase()
    const value = text.value.toLowerCase()
    let start = back
      ? value.lastIndexOf(needle, text.selectionStart - 1)
      : value.indexOf(needle, text.selectionEnd)
    if (start < 0 || (back && !text.selectionStart))
      start = back ? value.lastIndexOf(needle) : value.indexOf(needle)
    search.setCustomValidity(start < 0 ? 'No match in the script.' : '')
    if (start < 0) return search.reportValidity()
    selectInEditor(text, start, needle.length)
  }
  $('searchNext').onclick = () => find()
  $('searchPrev').onclick = () => find(true)
  search.oninput = () => search.setCustomValidity('')
  dialog.onkeydown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
      e.preventDefault()
      if (!dialog.matches(':modal')) $('expandScript').click()
      search.focus()
      search.select()
    } else if (e.target === search && e.key === 'Enter') {
      e.preventDefault()
      find(e.shiftKey)
    }
  }
  function apply(kind) {
    menu.hidePopover()
    const edit = markerEdit(text.value, text.selectionStart, kind)
    text.focus({ preventScroll: true })
    if (!edit) return
    const { start, end, value, select } = edit
    text.setSelectionRange(start, end)
    // Chromium's native edit keeps marker clicks in the same undo history as typing.
    document.execCommand(value ? 'insertText' : 'delete', false, value)
    if (select) {
      const from = start + value.indexOf(select)
      text.setSelectionRange(from, from + select.length)
    } else {
      const at = start + (value.endsWith('\n') ? 0 : value.length)
      text.setSelectionRange(at, at)
    }
    refresh()
  }
  for (const kind of names) {
    const b = document.createElement('button')
    b.dataset.mark = kind
    b.textContent = kind === 'Remove' ? 'Remove marker' : kind
    menu.append(b)
    if (['Intro', 'Pre-chorus', 'Solo', 'Outro'].includes(kind)) {
      const extra = b.cloneNode(true)
      extra.className = 'extraMarker'
      tools.insertBefore(extra, $('moreMarkers'))
    }
  }
  for (const group of [tools, menu]) {
    group.onmousedown = (e) => {
      if (e.target.closest('[data-mark]')) e.preventDefault()
    }
    group.onclick = (e) => {
      const b = e.target.closest('[data-mark]')
      if (b) apply(b.dataset.mark)
    }
  }
  function placeMenu(x, y) {
    menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px'
    menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px'
  }
  $('moreMarkers').onclick = (e) => {
    e.preventDefault()
    if (menu.matches(':popover-open')) return menu.hidePopover()
    const r = $('moreMarkers').getBoundingClientRect()
    menu.showPopover()
    placeMenu(r.left, r.bottom + 4)
  }
  text.oncontextmenu = (e) => {
    e.preventDefault()
    menu.showPopover()
    placeMenu(e.clientX, e.clientY)
  }
  return {
    ...editorLayout($, save),
    reset() {
      moves = null
      title.value = $('showTitle').value
      refresh()
    },
    mapPosition(before, after, position) {
      if (!moves || before === after || after === moves.base)
        return editedPosition(before, after, position)
      const original = editedPosition(before, moves.base, position)
      const leading = (s) => s.slice(0, s.length - s.trimStart().length).split('\n').length - 1
      const line = moves.order.indexOf(Math.floor(original) + leading(moves.base))
      if (line < 0) return editedPosition(before, after, position)
      const mapped = line - leading(moves.result) + (original % 1)
      return editedPosition(moves.result, after, mapped)
    },
  }
}

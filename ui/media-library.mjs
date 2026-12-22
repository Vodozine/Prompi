import { move } from './model.mjs'
import { release } from './visual-feed.mjs'

// Both views use the show's clip order. The player and song cues keep their clip IDs.
export function mediaLibrary(host, $, choose, saveOrder) {
  const { icon, clock, choices, enableOrdering } = host
  const root = $('Clips')
  const rows = new Map()
  let clips = [],
    urls = {},
    list = host.mediaList
  let live, preview, inspected
  const empty = document.createElement('div')
  empty.className = 'vs-empty'

  function setView(on) {
    list = on
    $('List').setAttribute('aria-pressed', on)
    $('Grid').setAttribute('aria-pressed', !on)
    root.classList.toggle('vs-list', on)
    for (const row of rows.values()) {
      row.classList.toggle('track', on)
      row.draggable = on
    }
  }
  function reveal(clip) {
    rows.get(clip?.id)?.scrollIntoView({ block: 'nearest' })
  }
  function switchView(on) {
    if (list === on) return
    setView(on)
    host.setMediaList(on)
    reveal(preview || live || inspected)
  }
  $('List').onclick = () => switchView(true)
  $('Grid').onclick = () => switchView(false)

  function filter() {
    const search = $('Search').value.trim().toLowerCase()
    let visible = 0
    for (const c of clips) {
      const row = rows.get(c.id)
      row.hidden = !c.name.toLowerCase().includes(search)
      if (!row.hidden) visible++
    }
    empty.textContent = search
      ? 'No matching media'
      : 'Drop videos, images or music here to build your show.'
    if (visible) empty.remove()
    else root.append(empty)
  }
  $('Search').oninput = filter

  function nextClip() {
    const current = clips.indexOf(live)
    return clips.find((c, i) => i > current && c.kind !== 'audio')
  }
  function cue(c) {
    if (!c) return
    if (rows.get(c.id).hidden) {
      $('Search').value = ''
      filter()
    }
    choose(c)
    reveal(c)
  }
  $('CueNext').onclick = () => cue(nextClip())

  function update(current, ready, selected) {
    live = current
    preview = ready
    inspected = selected
    const next = nextClip()
    $('CueNext').disabled = !next || next === preview
    $('CueNext').title = next ? 'Preview · ' + next.name : 'No more visuals'
    for (const c of clips) {
      const row = rows.get(c.id)
      const pick = row.querySelector('.pick')
      const active = c === inspected
      row.classList.toggle('active', active)
      pick.setAttribute('aria-pressed', active)
      const state = c === live ? 'Live' : c === preview ? 'Preview' : c === next ? 'Next' : ''
      row.dataset.state = state
      row.querySelector('.vs-clip-state').textContent = state
    }
  }

  function reordered(c) {
    for (const [i, item] of clips.entries()) {
      const row = rows.get(item.id)
      if (root.children[i] !== row) root.moveBefore(row, root.children[i])
      row.querySelector('.num').textContent = String(i + 1).padStart(2, '0')
    }
    update(live, preview, inspected)
    saveOrder()
    reveal(c)
  }
  // When searching, only swap the matching slots. Hidden cues keep their positions.
  function reorder(from, to) {
    const visible = clips.filter((c) => !rows.get(c.id).hidden)
    const item = visible[from]
    if (!item || !move(visible, item.id, to)) return
    let i = 0
    for (const [index, c] of clips.entries()) {
      if (!rows.get(c.id).hidden) clips[index] = visible[i++]
    }
    reordered(item)
  }
  enableOrdering(root, reorder, '.track:not([hidden])')

  function menu(anchor, c) {
    const visible = clips.filter((item) => !rows.get(item.id).hidden)
    const i = visible.indexOf(c)
    const actions = [
      ['arrow-up', 'Move up', () => reorder(i, i - 1), i === 0],
      ['arrow-down', 'Move down', () => reorder(i, i + 1), i === visible.length - 1],
    ]
    if (c.kind !== 'audio')
      actions.unshift([
        'corner-down-right',
        'Play next',
        () => {
          if (c === live) return
          // Removing a clip above Live also shifts Live up by one row.
          const current = clips.indexOf(live)
          const destination = clips.indexOf(c) < current ? current : current + 1
          if (move(clips, c.id, destination)) reordered(c)
          cue(c)
        },
        c === live || !urls[c.id],
      ])
    choices(anchor, actions, $('MediaMenu'))
  }

  function render(items, sources) {
    clips = items
    urls = sources
    for (const el of root.querySelectorAll('video,img')) release(el)
    root.replaceChildren()
    rows.clear()
    for (const [i, c] of clips.entries()) {
      const row = document.createElement('div')
      row.className = 'vs-clip'
      row.dataset.id = c.id
      row.innerHTML =
        icon('grip-vertical') +
        '<button class="pick"><span class="num"></span><span class="vs-thumb"></span>' +
        '<span class="vs-clip-info"><span class="vs-clip-name"></span><span class="vs-clip-detail"></span></span>' +
        '<span class="vs-clip-state"></span></button>' +
        '<button class="more" title="Media options">' +
        icon('ellipsis') +
        '</button>'
      const pick = row.querySelector('.pick')
      pick.title = c.name
      row.querySelector('.num').textContent = String(i + 1).padStart(2, '0')
      const title = row.querySelector('.vs-clip-name')
      title.textContent = (urls[c.id] ? '' : 'Missing · ') + c.name
      if (!urls[c.id]) title.classList.add('vs-warn')
      const detail = row.querySelector('.vs-clip-detail')
      detail.textContent = { audio: 'Music', video: 'Video', image: 'Image' }[c.kind]
      const thumb = row.querySelector('.vs-thumb')
      thumb.innerHTML = icon(c.kind === 'audio' ? 'music-2' : c.kind === 'image' ? 'image' : 'film')
      if (urls[c.id] && c.kind !== 'audio') {
        const el = document.createElement(c.kind === 'image' ? 'img' : 'video')
        el.draggable = false
        if (c.kind === 'video') {
          el.muted = true
          el.preload = 'metadata'
          el.onloadedmetadata = () => {
            if (Number.isFinite(el.duration)) detail.textContent = 'Video · ' + clock(el.duration)
            el.currentTime = Math.min(0.25, el.duration / 2)
          }
        }
        el.onerror = () => el.remove()
        el.src = urls[c.id]
        thumb.append(el)
      }
      pick.onclick = () => choose(c)
      row.querySelector('.more').onclick = (e) => menu(e.currentTarget, c)
      row.oncontextmenu = (e) => {
        e.preventDefault()
        menu(row, c)
      }
      rows.set(c.id, row)
      root.append(row)
    }
    setView(list)
    filter()
  }
  return { render, update }
}

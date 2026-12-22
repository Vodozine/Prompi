import { areaFor, bounds, newScreen, newGroup } from './production.mjs'
import { draw } from './visual-feed.mjs'

export function stageLayout({
  $,
  api,
  project,
  mixer,
  options,
  save,
  report,
  selectGroup,
  selected,
  refresh,
}) {
  let screen = project.screens[0],
    editing = false,
    scale = 1
  let outputs = { screens: [], target: null, audience: {} }
  const views = new Map()
  const surface = $('Surface')
  const current = () => project.groups.find((g) => g.id === selected())
  const fields = ['x', 'y', 'w', 'h']
  const panel = $('OutputPanel')
  let connecting = false

  async function connect(screenId, displayId) {
    if (connecting || screen?.id !== screenId) return
    connecting = true
    panel.hidePopover()
    routeOptions()
    try {
      await api.audience(screenId, displayId)
    } catch (e) {
      report(e)
    } finally {
      connecting = false
      routeOptions()
    }
  }

  function routeOptions() {
    const used = outputs.audience
    const count = Object.keys(used).length
    $('RouteCount').textContent = count
      ? count + ' of ' + project.screens.length + ' connected'
      : 'Preview only'
    const screenId = screen?.id
    const active = outputs.screens.find((d) => d.id === used[screenId])
    $('Output').disabled = !screen || connecting
    $('Output').classList.toggle('connected', !!active)
    $('OutputName').textContent = active?.name ?? 'Choose monitor'
    $('OutputTitle').textContent = 'Video output · ' + (screen?.name ?? '')
    $('StopOutput').hidden = !active
    $('StopOutput').onclick = () => connect(screenId, null)
    const list = $('DisplayList')
    list.replaceChildren()
    let available = false
    for (const d of outputs.screens) {
      const assigned = project.screens.find((s) => used[s.id] === d.id)
      const button = document.createElement('button')
      button.textContent = d.name
      button.disabled = d.operator || d.id === outputs.target || !!assigned
      button.setAttribute('aria-pressed', d === active)
      const caption = document.createElement('small')
      let role = 'Start output'
      if (d.operator) role = 'Operator'
      else if (d.id === outputs.target) role = 'Performer · Lyrics'
      else if (assigned) role = 'Video · ' + assigned.name
      else available = true
      caption.textContent = d.bounds.width + ' × ' + d.bounds.height + ' · ' + role
      button.append(caption)
      button.onclick = () => connect(screenId, d.id)
      list.append(button)
    }
    let help = 'Choose a monitor to start video output.'
    if (active) help = 'Stopping this output keeps your virtual screen and layout.'
    else if (!available) {
      if (outputs.target != null)
        help = 'To use the lyrics monitor for video, stop performer output in Prompter first.'
      else if (count)
        help = 'All monitors are in use. Stop another video output to free its monitor.'
      else
        help =
          'Connect another monitor and extend your desktop. You can rehearse here with one screen.'
    }
    $('OutputHelp').textContent = help
    $('RemoveScreen').disabled =
      !screen || connecting || project.screens.length === 1 || used[screenId] != null
    for (const s of project.screens) {
      const label = views.get(s.id)?.label
      const display = outputs.screens.find((d) => d.id === used[s.id])
      if (label) label.textContent = display ? '● ' + s.name + ' · ' + display.name : s.name
    }
  }
  function inspector() {
    const group = current()
    $('ScreenName').value = screen?.name || ''
    $('ScreenName').disabled = !screen
    options(
      $('Group'),
      project.groups.map((g) => [g.id, g.name]),
      screen?.group,
    )
    $('Group').disabled = !screen
    for (const key of fields) {
      const input = $(key.toUpperCase())
      input.value = screen?.[key] ?? ''
      input.disabled = !screen
    }
    $('GroupName').value = group.name
    $('Mode').value = group.panorama ? 'span' : 'copy'
    $('RemoveGroup').disabled =
      project.groups.length === 1 || project.screens.some((s) => s.group === group.id)
    routeOptions()
  }

  function fit() {
    const area = bounds(project.screens)
    const width = surface.clientWidth,
      height = surface.clientHeight
    if (!width || !height) return
    const margin = editing ? 0.76 : 0.9
    scale = margin * Math.min(width / area.w, height / area.h)
    for (const s of project.screens) {
      const { button } = views.get(s.id)
      Object.assign(button.style, {
        left: (width - area.w * scale) / 2 + (s.x - area.x) * scale + 'px',
        top: (height - area.h * scale) / 2 + (s.y - area.y) * scale + 'px',
        width: s.w * scale + 'px',
        height: s.h * scale + 'px',
      })
    }
  }
  const observer = new ResizeObserver(fit)
  observer.observe(surface)

  function createViews() {
    views.clear()
    surface.replaceChildren()
    for (const s of project.screens) {
      const button = document.createElement('button')
      const canvas = document.createElement('canvas')
      const label = document.createElement('span')
      button.className = 'vs-screen'
      button.append(canvas, label)
      button.title = s.name
      views.set(s.id, { button, canvas, label })
      surface.append(button)
      let drag
      button.onclick = () => {
        screen = s
        selectGroup(s.group)
      }
      button.onpointerdown = (e) => {
        if (!editing || e.button !== 0) return
        button.setPointerCapture(e.pointerId)
        screen = s
        selectGroup(s.group)
        drag = { x: e.clientX, y: e.clientY, left: s.x, top: s.y }
      }
      button.onpointermove = (e) => {
        if (!drag || !button.hasPointerCapture(e.pointerId)) return
        s.x = Math.min(100000, Math.max(0, Math.round(drag.left + (e.clientX - drag.x) / scale)))
        s.y = Math.min(100000, Math.max(0, Math.round(drag.top + (e.clientY - drag.y) / scale)))
        button.style.transform =
          'translate(' + (s.x - drag.left) * scale + 'px,' + (s.y - drag.top) * scale + 'px)'
        $('X').value = s.x
        $('Y').value = s.y
      }
      button.onlostpointercapture = () => {
        drag = null
        button.style.transform = ''
        fit()
        save()
      }
    }
    fit()
  }

  function update() {
    if (!project.screens.includes(screen) || screen?.group !== selected())
      screen = project.screens.find((s) => s.group === selected())
    for (const s of project.screens) {
      const { button } = views.get(s.id)
      button.setAttribute('aria-pressed', editing ? screen === s : s.group === selected())
      button.title = s.name
    }
    inspector()
  }
  function change() {
    save()
    fit()
    update()
    refresh()
  }
  $('Layout').onclick = () => {
    editing = !editing
    $('Layout').textContent = editing ? 'Done' : 'Screen layout'
    $('Layout').setAttribute('aria-pressed', editing)
    $('Switcher').hidden = editing
    $('Routing').hidden = !editing
    $('Map').classList.toggle('vs-edit', editing)
    update()
    fit()
  }
  $('NewScreen').onclick = () => {
    const area = bounds(project.screens)
    const s = newScreen(
      selected(),
      'Screen ' + (project.screens.length + 1),
      Math.min(area.x + area.w + 80, 100000),
    )
    project.screens.push(s)
    screen = s
    createViews()
    change()
  }
  $('RemoveScreen').onclick = () => {
    if (!screen || outputs.audience[screen.id] != null || project.screens.length === 1) return
    project.screens.splice(project.screens.indexOf(screen), 1)
    screen = project.screens[0]
    createViews()
    selectGroup(screen.group)
    change()
  }
  $('NewGroup').onclick = () => {
    const g = newGroup('Group ' + (project.groups.length + 1))
    project.groups.push(g)
    if (screen) screen.group = g.id
    selectGroup(g.id)
    change()
  }
  $('NewGroup').title = 'Move the selected screen into a new group'
  $('RemoveGroup').onclick = () => {
    const id = selected()
    if (project.groups.length === 1 || project.screens.some((s) => s.group === id)) return
    mixer.clear(id)
    project.cues = project.cues.filter((c) => c.group !== id)
    project.groups = project.groups.filter((g) => g.id !== id)
    if (project.source === id) project.source = ''
    selectGroup(project.groups[0].id)
    change()
  }
  $('Group').onchange = () => {
    screen.group = $('Group').value
    selectGroup(screen.group)
    change()
  }
  $('ScreenName').onchange = () => {
    screen.name = $('ScreenName').value.trim() || screen.name
    change()
  }
  $('GroupName').onchange = () => {
    current().name = $('GroupName').value.trim() || current().name
    change()
  }
  $('Mode').onchange = () => {
    current().panorama = $('Mode').value === 'span'
    change()
  }
  for (const field of fields) {
    const input = $(field.toUpperCase())
    input.onchange = () => {
      const size = ['w', 'h'].includes(field)
      const value = Math.round(+input.value)
      if (input.value && value >= (size ? 1 : 0) && value <= (size ? 20000 : 100000))
        screen[field] = value
      change()
    }
  }
  createViews()
  update()
  return {
    update,
    outputs(data) {
      outputs = data
      routeOptions()
    },
    draw() {
      for (const s of project.screens) {
        const g = mixer.group(s.group)
        draw(views.get(s.id).canvas, s, areaFor(project, s), g.layers, g.dimmer, 640)
      }
    },
    destroy() {
      observer.disconnect()
      if (editing) $('Layout').click()
    },
  }
}

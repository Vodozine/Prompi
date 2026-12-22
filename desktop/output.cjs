const { BrowserWindow, screen } = require('electron')
const path = require('node:path')

// The operator owns playback. The performer window only receives script and timing data.
module.exports = function createOutput(operator, updatePower) {
  const outputs = new Map()
  const performer = 'prompter'
  let operatorId = screen.getDisplayMatching(operator.getBounds()).id

  function displays() {
    if (!operator.isMinimized()) operatorId = screen.getDisplayMatching(operator.getBounds()).id
    return screen.getAllDisplays().map(({ id, label, bounds }, index) => ({
      id,
      name: label ? `${index + 1} · ${label}` : `Display ${index + 1}`,
      bounds,
      operator: id === operatorId,
    }))
  }

  const available = (id) => displays().find((d) => d.id === id && !d.operator)

  function status(message) {
    if (operator.isDestroyed()) return
    const prompt = outputs.get(performer)
    updatePower(outputs.size > 0)
    operator.webContents.send('output-status', {
      screens: displays(),
      target: prompt?.ready ? prompt.id : null,
      audience: Object.fromEntries(
        [...outputs]
          .filter(([key, item]) => key !== performer && item.ready)
          .map(([key, item]) => [key, item.id]),
      ),
      message,
    })
  }

  function remove(key) {
    const old = outputs.get(key)
    outputs.delete(key)
    if (old && !old.win.isDestroyed()) old.win.destroy()
  }
  function stopAll() {
    for (const key of outputs.keys()) remove(key)
    updatePower(false)
  }

  function refresh() {
    let warning
    for (const [key, item] of outputs) {
      const display = available(item.id)
      if (!display) {
        remove(key)
        warning = 'Output stopped. A display disconnected or became the operator screen.'
      } else item.win.setBounds(display.bounds)
    }
    status(warning)
  }

  async function start(id, key = performer) {
    if (id === null) {
      remove(key)
      return status()
    }
    const display = available(id)
    if (!display) throw Error('Choose a separate, extended display.')
    for (const [other, item] of outputs)
      if (other !== key && item.id === id) throw Error('That display already has an output.')
    remove(key)
    const isPrompt = key === performer
    const win = new BrowserWindow({
      ...display.bounds,
      title: isPrompt ? 'Prompi! — Performer' : 'Prompi! — Visuals',
      show: false,
      backgroundColor: '#000000',
      frame: false,
      hasShadow: false,
      roundedCorners: false,
      focusable: false,
      skipTaskbar: true,
      enableLargerThanScreen: true,
      movable: false,
      resizable: false,
      fullscreenable: false,
      webPreferences: {
        preload: path.join(__dirname, 'output-preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required',
      },
    })
    const item = { win, id, ready: false }
    outputs.set(key, item)
    if (!isPrompt) {
      win.webContents.setAudioMuted(true)
      win.webContents.ipc.on('visual-health', (event, state) => {
        if (
          outputs.get(key) !== item ||
          operator.isDestroyed() ||
          event.senderFrame !== win.webContents.mainFrame
        )
          return
        operator.webContents.send('visual-health', key, id, state)
      })
    }
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    function lost() {
      if (outputs.get(key) !== item) return
      remove(key)
      status('Output closed. Select the display to reconnect.')
    }
    win.webContents.on('render-process-gone', lost)
    win.on('closed', lost)
    try {
      win.setAlwaysOnTop(true, 'pop-up-menu')
      await win.loadFile(
        path.join(__dirname, isPrompt ? '../ui/output.html' : '../ui/audience.html'),
      )
      if (outputs.get(key) !== item) return
      const current = available(id)
      if (!current) return lost()
      win.setBounds(current.bounds)
      win.showInactive()
      item.ready = true
      status()
    } catch (error) {
      if (outputs.get(key) === item) {
        remove(key)
        status()
        throw error
      }
    }
  }

  function moved() {
    if (
      !operator.isMinimized() &&
      screen.getDisplayMatching(operator.getBounds()).id !== operatorId
    )
      refresh()
  }
  const events = ['display-added', 'display-removed', 'display-metrics-changed']
  for (const event of events) screen.on(event, refresh)
  operator.on('move', moved)
  operator.on('resize', moved)
  operator.webContents.on('render-process-gone', stopAll)
  operator.webContents.on('did-start-loading', stopAll)
  operator.on('closed', () => {
    for (const event of events) screen.off(event, refresh)
    stopAll()
  })
  return {
    start,
    status,
    audience(key, id) {
      if (typeof key !== 'string' || !/^[a-f0-9-]{36}$/.test(key)) throw Error('Invalid screen.')
      return start(id, key)
    },
    visuals(frames) {
      for (const [key, item] of outputs)
        if (key !== performer && item.ready && frames[key])
          item.win.webContents.send('prompt', frames[key])
    },
    sync(data) {
      const item = outputs.get(performer)
      if (item?.ready) item.win.webContents.send('prompt', data)
    },
  }
}

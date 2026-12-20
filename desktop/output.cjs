const { BrowserWindow, screen } = require('electron')
const path = require('node:path')

// The operator owns playback. The performer window only receives script and timing data.
module.exports = function createOutput(operator, updatePower) {
  let target = null
  let window = null
  let ready = false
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
    operator.webContents.send('output-status', {
      screens: displays(),
      target: ready ? target : null,
      message,
    })
  }

  function stop(message) {
    const old = window
    window = null
    target = null
    ready = false
    if (old && !old.isDestroyed()) old.destroy()
    updatePower(false)
    status(message)
  }

  function refresh() {
    if (window) {
      const display = available(target)
      if (!display) return stop('Output stopped. The performer display is no longer separate.')
      window.setBounds(display.bounds)
    }
    status()
  }

  async function start(id) {
    if (id === null) return stop()
    const display = available(id)
    if (!display) throw Error('Choose a separate, extended display.')
    if (window) stop()
    const win = new BrowserWindow({
      ...display.bounds,
      title: 'Prompi! — Performer',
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
      },
    })
    target = id
    window = win
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    win.webContents.on('render-process-gone', () => {
      if (window === win) stop('Performer output failed. Reopen Output to reconnect.')
    })
    win.on('closed', () => {
      if (window === win) stop('Performer output closed.')
    })
    try {
      win.setAlwaysOnTop(true, 'pop-up-menu')
      await win.loadFile(path.join(__dirname, '../ui/output.html'))
      if (window !== win) return
      const current = available(id)
      if (!current) return stop('Performer display disconnected.')
      win.setBounds(current.bounds)
      win.showInactive()
      ready = true
      updatePower(true)
      status()
    } catch (error) {
      if (window === win) {
        stop()
        throw error
      }
    }
  }

  function moved() {
    if (!operator.isMinimized() && screen.getDisplayMatching(operator.getBounds()).id !== operatorId)
      refresh()
  }
  const events = ['display-added', 'display-removed', 'display-metrics-changed']
  for (const event of events) screen.on(event, refresh)
  operator.on('move', moved)
  operator.on('resize', moved)
  operator.webContents.on('render-process-gone', () => stop())
  operator.webContents.on('did-start-loading', () => {
    if (window) stop()
  })
  operator.on('closed', () => {
    for (const event of events) screen.off(event, refresh)
    stop()
  })
  return {
    start,
    status,
    sync(data) {
      if (ready) window.webContents.send('prompt', data)
    },
  }
}

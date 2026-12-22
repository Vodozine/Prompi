const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  powerSaveBlocker,
  session,
  shell,
  safeStorage,
} = require('electron')
const { createUpdates } = require('./updates.cjs')
const path = require('node:path')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const createOutput = require('./output.cjs')
const { createMedia } = require('./media.cjs')
const { createRemote } = require('./remote.cjs')
const remote = createRemote((id, data) => main.webContents.send('remote-request', id, data))
const { accounts } = require('./accounts.cjs')
const { createAssistant } = require('./assistant.cjs')
let providers, assistant
function deactivate() {
  assistant.close()
  providers.cancel()
}
const page = pathToFileURL(path.join(__dirname, '../ui/index.html')).href
let main, blocker, output
let projecting = false
let prompting = false

function awake(on) {
  prompting = on
  const enabled = prompting || projecting
  if (enabled && blocker == null) blocker = powerSaveBlocker.start('prevent-display-sleep')
  if (!enabled && blocker != null) {
    powerSaveBlocker.stop(blocker)
    blocker = undefined
  }
}

function createWindow() {
  main = new BrowserWindow({
    width: 1360,
    height: 870,
    minWidth: 900,
    minHeight: 610,
    backgroundColor: '#1b1c21',
    ...(process.platform === 'darwin' && {
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 19, y: 25 },
    }),
    title: 'Prompi!',
    ...(process.platform === 'win32' &&
      !app.isPackaged && {
        icon: path.join(__dirname, 'Prompi.ico'),
      }),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  })
  output = createOutput(main, (on) => {
    projecting = on
    awake(prompting)
  })
  main.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  main.webContents.on('did-start-loading', remote.stop)
  main.webContents.on('render-process-gone', remote.stop)
  main.webContents.on('did-start-loading', deactivate)
  main.webContents.on('render-process-gone', deactivate)
  main.webContents.on('will-navigate', (event) => event.preventDefault())
  main.once('ready-to-show', () => main.show())
  main.on('leave-full-screen', () => main.webContents.send('left-stage'))
  main.on('closed', () => {
    deactivate()
    remote.stop()
    awake(false)
    main = null
  })
  main.loadURL(page)
}

function write(file, content) {
  const temp = file + '.' + process.pid + '.tmp'
  try {
    fs.writeFileSync(temp, content, { encoding: 'utf8', flag: 'wx', flush: true })
    fs.renameSync(temp, file)
  } catch (err) {
    if (err.code !== 'EEXIST') fs.rmSync(temp, { force: true })
    throw err
  }
}

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('io.github.vodozine.prompi')
  const state = path.join(app.getPath('userData'), 'session.json')
  const trusted = (contents) =>
    contents && contents === main?.webContents && contents.getURL() === page
  // Chromium can request midiSysex even for requestMIDIAccess({ sysex: false }).
  const allow = (contents, permission) =>
    !!trusted(contents) && ['midi', 'midiSysex', 'speaker-selection'].includes(permission)
  session.defaultSession.setPermissionCheckHandler(allow)
  session.defaultSession.setPermissionRequestHandler((contents, permission, reply) =>
    reply(allow(contents, permission)),
  )
  Menu.setApplicationMenu(
    process.platform === 'darwin'
      ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }])
      : null,
  )
  const handle = (name, fn) =>
    ipcMain.handle(name, (event, ...args) => {
      if (!trusted(event.sender) || event.senderFrame !== event.sender.mainFrame)
        throw Error('Invalid sender')
      return fn(...args)
    })
  handle('load', () => (fs.existsSync(state) ? fs.readFileSync(state, 'utf8') : null))
  handle('store', (content) => write(state, content))
  handle('export', async (name, content) => {
    const { canceled, filePath } = await dialog.showSaveDialog(main, {
      defaultPath: name.replace(/[^\p{L}\p{N} _-]/gu, '_') + '.prompi',
      filters: [{ name: 'Prompi setlist or show', extensions: ['prompi'] }],
    })
    if (!canceled) write(filePath, content)
    return !canceled
  })
  handle('stage', (on) => main.setFullScreen(on))
  handle('displays', () => output.status())
  handle('media', createMedia(() => main, app.getPath('userData'), dialog, write))
  handle('audience', (key, id) => output.audience(key, id))
  handle('visual-sync', (frames) => output.visuals(frames))
  handle('output', (id) => output.start(id))
  handle('sync', (data) => output.sync(data))
  handle('awake', awake)
  handle('remote-server', remote.settings)
  handle('remote-reply', remote.reply)
  providers = accounts({
    directory: app.getPath('userData'),
    safeStorage,
    open: (url) => shell.openExternal(url),
    showCode: (code) => main.webContents.send('grok-code', code),
  })
  assistant = createAssistant(providers)
  handle('assistant', assistant.handle)
  handle('accounts', (action, value) => {
    if (action !== 'status') assistant.close()
    return providers.manage(action, value)
  })
  const updates = createUpdates({
    app,
    shell,
    installed:
      process.platform === 'win32' &&
      fs
        .readdirSync(path.dirname(process.execPath))
        .some((name) => /^unins\d{3}\.exe$/i.test(name)),
    progress: (percent) => main?.webContents.send('update-progress', percent),
    canRestart: () =>
      !!main &&
      !prompting &&
      !projecting &&
      !main.isFullScreen() &&
      BrowserWindow.getAllWindows().length === 1,
  })
  handle('version', () => updates.version)
  handle('update', (action) => updates.run(action))
  createWindow()
  app.on('activate', () => {
    if (!main) createWindow()
  })
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

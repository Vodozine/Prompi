const { contextBridge, ipcRenderer, webUtils } = require('electron')
const invoke =
  (channel) =>
  (...args) =>
    ipcRenderer.invoke(channel, ...args)
contextBridge.exposeInMainWorld('prompi', {
  mac: process.platform === 'darwin',
  load: invoke('load'),
  store: invoke('store'),
  version: invoke('version'),
  update: invoke('update'),
  onUpdateProgress: (fn) => ipcRenderer.on('update-progress', (_, percent) => fn(percent)),
  export: invoke('export'),
  stage: invoke('stage'),
  awake: invoke('awake'),
  remoteServer: invoke('remote-server'),
  assistant: invoke('assistant'),
  accounts: invoke('accounts'),
  onGrokCode: (fn) => ipcRenderer.on('grok-code', (_, code) => fn(code)),
  remoteReply: invoke('remote-reply'),
  onRemote: (fn) => ipcRenderer.on('remote-request', (_, id, data) => fn(id, data)),
  displays: invoke('displays'),
  media: invoke('media'),
  dropMedia: (files) =>
    ipcRenderer.invoke(
      'media',
      'drop',
      files.map((file) => webUtils.getPathForFile(file)),
    ),
  audience: invoke('audience'),
  visuals: invoke('visual-sync'),
  onPlayback: (fn) => ipcRenderer.on('visual-health', (_, key, id, state) => fn(key, id, state)),
  output: invoke('output'),
  sync: invoke('sync'),
  onOutput: (fn) => {
    ipcRenderer.on('output-status', (_, data) => fn(data))
  },
  onLeave: (fn) => ipcRenderer.on('left-stage', () => fn()),
})

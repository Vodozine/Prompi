const { contextBridge, ipcRenderer } = require('electron')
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
  displays: invoke('displays'),
  output: invoke('output'),
  sync: invoke('sync'),
  onOutput: (fn) => {
    ipcRenderer.on('output-status', (_, data) => fn(data))
  },
  onLeave: (fn) => ipcRenderer.on('left-stage', () => fn()),
})

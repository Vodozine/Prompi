const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('onPrompt', (fn) => {
  ipcRenderer.on('prompt', (_, data) => fn(data))
})

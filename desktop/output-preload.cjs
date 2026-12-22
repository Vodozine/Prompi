const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('reportPlayback', (state) => ipcRenderer.send('visual-health', state))
contextBridge.exposeInMainWorld('onPrompt', (fn) => {
  ipcRenderer.on('prompt', (_, data) => fn(data))
})

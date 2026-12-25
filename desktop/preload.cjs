const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', { platform: process.platform, frame: (symbol) => ipcRenderer.send('frame', String(symbol)) });

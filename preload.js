'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pet', {
  onAction: (cb) => ipcRenderer.on('pet-action', (_e, action) => cb(action)),
  onSize: (cb) => ipcRenderer.on('pet-size', (_e, size) => cb(size)),
  getSize: () => ipcRenderer.invoke('pet-get-size'),
  drag: (dx, dy) => ipcRenderer.send('pet-drag', dx, dy),
  menu: (x, y) => ipcRenderer.send('pet-menu', x, y),
  setSize: (size) => ipcRenderer.send('pet-set-size', size),
  quit: () => ipcRenderer.send('pet-quit'),
});

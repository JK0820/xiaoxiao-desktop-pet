'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('pet', {
  onAction: (cb) => ipcRenderer.on('pet-action', (_e, action) => cb(action)),
  onSize: (cb) => ipcRenderer.on('pet-size', (_e, size) => cb(size)),
  onSay: (cb) => ipcRenderer.on('pet-say', (_e, text) => cb(text)),
  getSize: () => ipcRenderer.invoke('pet-get-size'),
  drag: (dx, dy) => ipcRenderer.send('pet-drag', dx, dy),
  menu: (x, y) => ipcRenderer.send('pet-menu', x, y),
  setSize: (size) => ipcRenderer.send('pet-set-size', size),
  quit: () => ipcRenderer.send('pet-quit'),
  openChat: () => ipcRenderer.send('chat-open'),
});
contextBridge.exposeInMainWorld('chat', {
  send: (text) => ipcRenderer.send('chat-send', text),
  abort: () => ipcRenderer.send('chat-abort'),
  getConfig: () => ipcRenderer.invoke('chat-get-config'),
  saveConfig: (cfg) => ipcRenderer.send('chat-save-config', cfg),
  getHistory: () => ipcRenderer.invoke('chat-get-history'),
  clearHistory: () => ipcRenderer.send('chat-clear-history'),
  onChunk: (cb) => ipcRenderer.on('chat-chunk', (_e, d) => cb(d)),
  onDone: (cb) => ipcRenderer.on('chat-done', (_e, t) => cb(t)),
  onError: (cb) => ipcRenderer.on('chat-error', (_e, m) => cb(m)),
  onProactive: (cb) => ipcRenderer.on('chat-proactive', (_e, t) => cb(t)),
  minimize: () => ipcRenderer.send('chat-minimize'),
  close: () => ipcRenderer.send('chat-close'),
});

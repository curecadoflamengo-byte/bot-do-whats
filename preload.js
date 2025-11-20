const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  joinGroups: (payload) => ipcRenderer.invoke('join-groups', payload),
  sendMessageNow: (payload) => ipcRenderer.invoke('send-message-now', payload),
  startSchedule: (payload) => ipcRenderer.invoke('start-schedule', payload),
  stopSchedule: () => ipcRenderer.invoke('stop-schedule'),

  onQR: (cb) => ipcRenderer.on('wa-qr', (ev, qr) => cb(qr)),
  onReady: (cb) => ipcRenderer.on('wa-ready', () => cb()),
  onJoinProgress: (cb) => ipcRenderer.on('join-progress', (ev, data) => cb(data)),
  onSendLog: (cb) => ipcRenderer.on('send-log', (ev, data) => cb(data)),
  onAuthFailure: (cb) => ipcRenderer.on('wa-auth-failure', (ev, msg) => cb(msg)),
  onDisconnected: (cb) => ipcRenderer.on('wa-disconnected', (ev, reason) => cb(reason))
});
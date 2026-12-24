'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('castdock', {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  listDevices: () => ipcRenderer.invoke('adb:list'),
  startCast: (serial, settings) => ipcRenderer.invoke('cast:start', { serial, settings }),
  stopCast: () => ipcRenderer.invoke('cast:stop'),
  sendControl: (bytes) => ipcRenderer.send('cast:control', bytes),
  onCastEvent: (cb) => {
    const handler = (_evt, payload) => cb(payload);
    ipcRenderer.on('cast:event', handler);
    return () => ipcRenderer.removeListener('cast:event', handler);
  },
  saveFile: (payload) => ipcRenderer.invoke('dialog:save-file', payload),
  beginRecording: () => ipcRenderer.invoke('recording:begin'),
  writeRecordingChunk: (id, data) => ipcRenderer.invoke('recording:chunk', { id, data }),
  finishRecording: (payload) => ipcRenderer.invoke('recording:finish', payload),
  showItemInFolder: (p) => ipcRenderer.send('shell:show-item', p),
  setAlwaysOnTop: (flag) => ipcRenderer.invoke('window:set-always-on-top', flag),
});
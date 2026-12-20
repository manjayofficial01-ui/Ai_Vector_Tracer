/* AI Vector Tracer — preload bridge.
 * Exposes only a minimal, read-only surface to the renderer. The renderer does
 * not need Node access; this bridge exists so Electron-native menu commands can
 * reach the existing UI controller without changing its public behaviour.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', Object.freeze({
  isElectron: true,
  platform: process.platform,
  onNewImage: (handler) => {
    if (typeof handler !== 'function') return;
    ipcRenderer.on('menu:new-image', () => handler());
  }
}));

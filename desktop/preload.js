// Electron Preload Bridge — exposes safe read-only desktop metadata to the renderer
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('desktopConfig', {
  isDesktop: true,
  platform: process.platform,
  defaultServerUrl: process.env.DEFAULT_SERVER_URL || '',
});

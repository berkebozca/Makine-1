// Electron Main Process — MAKİNE PARTİSİ Windows Desktop Application
const path = require('path');
const { app, BrowserWindow, shell } = require('electron');
const { createGameServer } = require('../server/index');

let mainWindow = null;
let localServerHandle = null;

// Keep hardware-accelerated WebGL crisp for PS1/CRT shader rendering
app.commandLine.appendSwitch('ignore-gpu-blocklist');

async function createWindow() {
  // Start embedded loopback server on a free local port so ES modules, Three.js,
  // and offline/bot testing work identically without any browser required!
  const srv = createGameServer({ host: '127.0.0.1', port: 0, silent: true });
  localServerHandle = await srv.listen();
  const appUrl = `http://127.0.0.1:${localServerHandle.port}`;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 620,
    title: 'MAKİNE PARTİSİ // 5 Kişilik Endüstriyel Simülasyon',
    backgroundColor: '#040605',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Open any external http(s) links in the OS default browser safely
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(appUrl);
}

app.whenReady().then(createWindow).catch((err) => {
  console.error('Desktop başlatma hatası:', err);
  app.quit();
});

app.on('window-all-closed', async () => {
  if (localServerHandle) {
    try {
      await localServerHandle.close();
    } catch {
      // ignore
    }
    localServerHandle = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

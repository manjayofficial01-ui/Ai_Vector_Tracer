/* AI Vector Tracer — Electron main process.
 * Serves the exact same renderer used by the web app through a secure custom
 * protocol, so Web Workers and blob downloads behave like a normal web origin.
 */
'use strict';

const { app, BrowserWindow, dialog, shell, session, Menu, protocol } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const PROTOCOL = 'avt';
const ROOT = path.join(__dirname, '..');
const isDev = !app.isPackaged;

let mainWindow = null;

function registerProtocol() {
  protocol.registerSchemesAsPrivileged([{
    scheme: PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      allowServiceWorkers: false,
      stream: true,
      corsEnabled: true
    }
  }]);
}

function routeRequest(request, callback) {
  const url = new URL(request.url);
  let relative = decodeURIComponent(url.pathname);
  if (relative === '/' || relative === '') relative = '/index.html';
  const resolved = path.resolve(ROOT, '.' + relative);
  if (!resolved.startsWith(ROOT + path.sep) && resolved !== ROOT) {
    callback({ statusCode: 403, data: 'Forbidden' });
    return;
  }
  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      callback({ statusCode: 404, data: 'Not found' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const types = {
      '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
      '.woff2': 'font/woff2', '.map': 'application/json'
    };
    callback({ statusCode: 200, contentType: types[ext] || 'application/octet-stream', path: resolved });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    show: false,
    backgroundColor: '#f4f2ec',
    title: 'AI Vector Tracer',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  mainWindow.loadURL(`${PROTOCOL}://app/index.html`);
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (isDev) mainWindow.webContents.openDevTools({ mode: 'detach' });
  });

  mainWindow.on('closed', () => { mainWindow = null; });

  // Keep external links in the user's browser; never open them in the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${PROTOCOL}://`) && !url.startsWith('blob:')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

function configureSession() {
  const handler = session.defaultSession;

  // Blob downloads (SVG / PDF exports) get a native Save dialog.
  handler.on('will-download', (event, item) => {
    event.preventDefault();
    const suggested = item.getFilename() || 'trace.svg';
    dialog.showSaveDialog(mainWindow, {
      title: 'Save export',
      defaultPath: path.join(app.getPath('downloads'), suggested),
      filters: [
        { name: 'SVG', extensions: ['svg'] },
        { name: 'PDF', extensions: ['pdf'] },
        { name: 'All files', extensions: ['*'] }
      ]
    }).then(({ canceled, filePath }) => {
      if (canceled || !filePath) { item.cancel(); return; }
      item.setSavePath(filePath);
      item.resume();
    }).catch(() => item.cancel());
  });
}

function buildMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New image', accelerator: 'CmdOrCtrl+N', click: () => mainWindow?.webContents.send('menu:new-image') },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { type: 'separator' },
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
        { type: 'separator' }, { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Learn more',
          click: () => shell.openExternal('https://github.com/manjayofficial01-ui/Ai_Vector_Tracer')
        },
        {
          label: 'About AI Vector Tracer',
          click: () => dialog.showMessageBox(mainWindow, {
            type: 'info',
            title: 'AI Vector Tracer',
            message: 'AI Vector Tracer v2.0',
            detail: 'Turn a logo, icon, drawing or scan into a clean, editable SVG.\n\nTracing runs on your device. AI assist is optional and off by default.\n\nBy ViboCoder — Manjay Dongol 🇳🇵\nhttps://github.com/manjayofficial01-ui'
          })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// Optional CDP debugging for automated verification (AVT_DEBUG=1 npm start).
if (process.env.AVT_DEBUG) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env.AVT_DEBUG_PORT || '9223');
  app.commandLine.appendSwitch('remote-allow-origins', '*');
}

registerProtocol();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();

app.whenReady().then(() => {
  protocol.registerFileProtocol(PROTOCOL, routeRequest);
  configureSession();
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

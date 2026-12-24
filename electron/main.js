'use strict';

const { app, BrowserWindow, ipcMain, dialog, protocol, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { listDevices } = require('./adb');
const { CastSession } = require('./cast-session');
const { RecordingStore, toBuffer } = require('./recording-store');

let mainWindow = null;
let currentSession = null;
let recordingStore = null;

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
};

function getPaths() {
  const appPath = app.getAppPath();
  const binDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bin', 'win')
    : path.join(appPath, 'resources', 'bin', 'win');
  return {
    appPath,
    binDir,
    adbPath: process.env.CASTDOCK_ADB_PATH || path.join(binDir, 'adb.exe'),
    serverJarPath: path.join(binDir, 'scrcpy-server.jar'),
    rendererDir: path.join(appPath, 'dist'),
    iconPath: path.join(appPath, 'electron', 'assets', 'icon.png'),
    recordingsDir: path.join(app.getPath('videos'), 'CastDock'),
  };
}

function stopSession(reason = 'stopped') {
  if (currentSession) {
    const s = currentSession;
    currentSession = null;
    try {
      s.stop(reason);
    } catch {}
  }
}

function getRecordingStore() {
  if (!recordingStore) {
    recordingStore = new RecordingStore(path.join(app.getPath('temp'), 'CastDock'));
  }
  return recordingStore;
}

function saveDir(subdir) {
  return path.join(app.getPath('videos'), subdir || 'CastDock');
}

function sanitizeName(name, fallback = 'CastDock') {
  const value = String(name || '').replace(/[\\/:*?"<>|]/g, '_').trim();
  return value || fallback;
}

async function chooseSavePath(defaultName, filters, subdir) {
  const dir = saveDir(subdir);
  try {
    fs.mkdirSync(dir, { recursive: true });
  } catch {}
  const options = {
    title: '保存文件',
    defaultPath: path.join(dir, sanitizeName(defaultName)),
    filters: Array.isArray(filters) && filters.length ? filters : undefined,
  };
  return mainWindow
    ? dialog.showSaveDialog(mainWindow, options)
    : dialog.showSaveDialog(options);
}

function registerAppProtocol() {
  const { rendererDir } = getPaths();
  protocol.handle('app', async (request) => {
    try {
      const url = new URL(request.url);
      let pathname = decodeURIComponent(url.pathname);
      if (!pathname || pathname === '/') pathname = '/index.html';
      const target = path.resolve(rendererDir, '.' + pathname);
      const root = path.resolve(rendererDir);
      if (target !== root && !target.startsWith(root + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      const data = await fs.promises.readFile(target);
      const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
      return new Response(data, { status: 200, headers: { 'content-type': type } });
    } catch (err) {
      return new Response('Not Found: ' + (err && err.message), { status: 404 });
    }
  });
}

function createWindow() {
  const paths = getPaths();
  const icon = fs.existsSync(paths.iconPath) ? paths.iconPath : undefined;
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1140,
    minHeight: 730,
    backgroundColor: '#070b14',
    title: 'CastDock 有线投屏采集台',
    ...(icon ? { icon } : {}),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });
  mainWindow.on('closed', () => {
    stopSession('window-closed');
    mainWindow = null;
  });

  if (process.env.CASTDOCK_DEV_URL) {
    mainWindow.loadURL(process.env.CASTDOCK_DEV_URL);
  } else {
    mainWindow.loadURL('app://castdock/index.html');
  }
}

function registerIpc() {
  ipcMain.handle('app:info', async () => {
    const p = getPaths();
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      platform: process.platform,
      recordingsDir: p.recordingsDir,
      adbPresent: fs.existsSync(p.adbPath),
      scrcpyServerPresent: fs.existsSync(p.serverJarPath),
    };
  });

  ipcMain.handle('adb:list', async () => {
    const p = getPaths();
    return listDevices(p.adbPath);
  });

  ipcMain.handle('cast:start', async (_evt, payload) => {
    const p = getPaths();
    const { serial, settings } = payload || {};
    if (!serial) return { ok: false, error: '未选择设备' };
    stopSession('replaced');
    const sess = new CastSession({
      adbPath: p.adbPath,
      serverJarPath: p.serverJarPath,
      serial,
      settings: settings || {},
    });
    currentSession = sess;
    sess.on('event', (evt) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        mainWindow.webContents.send('cast:event', evt);
      } catch {}
    });
    try {
      await sess.start();
      return { ok: true };
    } catch (err) {
      if (currentSession === sess) currentSession = null;
      try {
        sess.stop('start-failed');
      } catch {}
      return { ok: false, error: (err && err.message) || '连接失败' };
    }
  });

  ipcMain.handle('cast:stop', async () => {
    stopSession('user');
    return { ok: true };
  });

  ipcMain.on('cast:control', (_evt, data) => {
    if (!currentSession) return;
    let buf;
    try {
      if (Buffer.isBuffer(data)) buf = data;
      else if (data instanceof ArrayBuffer) buf = Buffer.from(new Uint8Array(data));
      else if (ArrayBuffer.isView(data)) buf = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
      else return;
    } catch {
      return;
    }
    currentSession.sendControl(buf);
  });

  ipcMain.handle('dialog:save-file', async (_evt, payload) => {
    if (!mainWindow) return { ok: false, canceled: true };
    const { defaultName = 'CastDock', data, filters, subdir = 'CastDock' } = payload || {};
    const buf = toBuffer(data);
    if (!buf) return { ok: false, error: '无效的文件数据' };
    let result;
    try {
      result = await chooseSavePath(defaultName, filters, subdir);
    } catch (err) {
      return { ok: false, error: `无法打开保存对话框：${err.message}` };
    }
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    try {
      await fs.promises.writeFile(result.filePath, buf);
      return { ok: true, path: result.filePath };
    } catch (err) {
      return { ok: false, error: `写入文件失败：${err.message}` };
    }
  });

  ipcMain.handle('recording:begin', async () => {
    try {
      const { id } = await getRecordingStore().begin();
      return { ok: true, id };
    } catch (err) {
      return { ok: false, error: `无法创建录制临时文件：${err.message}` };
    }
  });

  ipcMain.handle('recording:chunk', async (_evt, payload) => {
    const { id, data } = payload || {};
    if (!id) return { ok: false, error: '无效的录制会话' };
    try {
      const bytes = await getRecordingStore().append(id, data);
      return { ok: true, bytes };
    } catch (err) {
      return { ok: false, error: err.message || '写入录制文件失败' };
    }
  });

  ipcMain.handle('recording:finish', async (_evt, payload) => {
    const store = getRecordingStore();
    const { id, defaultName = 'CastDock.webm', filters, subdir = 'CastDock', discard = false } = payload || {};
    if (!id || !store.has(id)) return { ok: false, error: '录制会话不存在或已结束' };
    if (discard) {
      try {
        await store.discard(id);
      } catch {}
      return { ok: false, canceled: true };
    }
    if (!mainWindow) {
      try {
        await store.discard(id);
      } catch {}
      return { ok: false, canceled: true };
    }
    let result;
    try {
      result = await chooseSavePath(defaultName, filters, subdir);
    } catch (err) {
      try {
        await store.discard(id);
      } catch {}
      return { ok: false, error: `无法打开保存对话框：${err.message}` };
    }
    if (result.canceled || !result.filePath) {
      try {
        await store.discard(id);
      } catch {}
      return { ok: false, canceled: true };
    }
    try {
      await store.commit(id, result.filePath);
      return { ok: true, path: result.filePath };
    } catch (err) {
      try {
        await store.discard(id);
      } catch {}
      return { ok: false, error: `保存录制文件失败：${err.message}` };
    }
  });

  ipcMain.on('shell:show-item', (_evt, p) => {
    if (typeof p === 'string' && p) shell.showItemInFolder(p);
  });

  ipcMain.handle('window:set-always-on-top', async (_evt, flag) => {
    if (mainWindow) mainWindow.setAlwaysOnTop(!!flag);
    return !!(mainWindow && mainWindow.isAlwaysOnTop());
  });
}

function setupPermissions() {
  const ses = session.defaultSession;
  // 'fullscreen' is requested by the HTML Fullscreen API (toolbar button / F11).
  // Denying it makes requestFullscreen() reject and the fullscreen button do nothing.
  const allowed = new Set(['media', 'fullscreen']);
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(allowed.has(permission));
  });
  ses.setPermissionCheckHandler((wc, permission) => allowed.has(permission));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    getRecordingStore()
      .cleanupStale()
      .catch(() => {});
    registerAppProtocol();
    registerIpc();
    setupPermissions();
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    stopSession('app-quit');
    if (recordingStore) {
      recordingStore.cleanupAll().catch(() => {});
    }
  });
}
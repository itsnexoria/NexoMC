const { app, BrowserWindow } = require('electron');
const path = require('path');
const registerIpc = require('./ipc');
const tray = require('./tray');

let win;
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (!win.isVisible()) win.show(); if (win.isMinimized()) win.restore(); win.focus(); } });
  registerIpc(() => win);
}

app.whenReady().then(() => {
  if (!app.hasSingleInstanceLock()) return;
  win = new BrowserWindow({
    frame: false, width: 1160, height: 740, minWidth: 980, minHeight: 620, backgroundColor: '#08050a', title: 'NexoMC',
    icon: path.join(__dirname, '../renderer/assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, '../preload/preload.js'), contextIsolation: true, sandbox: true }
  });
  win.setMenuBarVisibility(false);
  // (the main process keeps normal priority: the game inherits it)
  // While the game runs (or the launcher is not focused) the launcher must not compete for CPU/GPU.
  const os = require('os');
  const throttle = () => {
    if (!win || win.isDestroyed()) return;
    let running = false;
    try { running = !!require('../core').isRunning(); } catch { /* core not loaded yet */ }
    const unfocused = !win.isFocused();
    try { win.webContents.setFrameRate(unfocused ? 5 : 60); } catch { /* unsupported */ }
    try { for (const m of app.getAppMetrics()) if (m.pid !== process.pid) os.setPriority(m.pid, unfocused && running ? os.constants.priority.PRIORITY_BELOW_NORMAL : os.constants.priority.PRIORITY_NORMAL); } catch { /* not permitted: ignore */ }
  };
  win.on('focus', throttle); win.on('blur', throttle);
  const tick = setInterval(throttle, 5000); tick.unref();
  // The UI is local only: never open popups or navigate away from it.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    let hide = false;
    try { hide = require('../core').getSettings().closeToTray && !app.isQuitting; } catch { /* settings unreadable: just close */ }
    if (hide && trayOk) { e.preventDefault(); win.hide(); }
  });
  try {
    trayOk = true; tray.init({
      getWin: () => win,
      isRunning: () => !!require('../core').isRunning(),
      quickLaunch: id => {
        const send = (ch, d) => { if (win && !win.isDestroyed()) win.webContents.send(ch, d); };
        require('../core').launch(id, send).catch(err => send('log', 'Launch failed: ' + err.message));
      }
    });
  } catch (e) { trayOk = false; console.error('tray unavailable:', e.message); }
  try { require('../core').setPresence('menu'); } catch { /* discord is optional */ }
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  const monitor = () => require('../core').monitorServers().catch(e => console.error('server monitor:', e.message));
  setTimeout(monitor, 20000).unref();
  setInterval(monitor, 5 * 60000).unref();
  setTimeout(() => { try { require('./updater').init(() => win); } catch (e) { console.error('updater unavailable:', e.message); } }, 15000);
});

let trayOk = false;
let quitting = false;
app.on('before-quit', e => {
  app.isQuitting = true;
  try {
    const core = require('../core');
    if (!quitting && core.runningServers()) {
      e.preventDefault(); quitting = true;
      core.stopAllServers().finally(() => app.quit());
    }
  } catch { /* core unavailable: just quit */ }
});
app.on('window-all-closed', () => app.quit());

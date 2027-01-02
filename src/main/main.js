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
  // Schedule optional work only while the launcher is in use.
  const foreground = () => !win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isFocused();
  let monitorTimer, updateTimer, updated = false;
  let nextMonitor = Date.now() + 20000;
  const monitor = async () => {
    if (!foreground()) return;
    nextMonitor = Date.now() + 5 * 60000;
    try { await require('../core').monitorServers(); }
    catch (e) { console.error('server monitor:', e.message); }
    schedule();
  };
  function schedule() {
    clearTimeout(monitorTimer);
    if (!foreground()) return;
    monitorTimer = setTimeout(monitor, Math.max(1500, nextMonitor - Date.now()));
    monitorTimer.unref();
  }
  function activity() {
    if (win.isDestroyed()) return;
    const active = foreground();
    win.webContents.send('window:active', active);
    schedule();
    clearTimeout(updateTimer);
    if (active && !updated && app.isPackaged) {
      updateTimer = setTimeout(() => {
        if (!foreground()) return;
        updated = true;
        try { require('./updater').init(() => win); }
        catch (e) { console.error('updater unavailable:', e.message); }
      }, 15000);
      updateTimer.unref();
    }
  }
  for (const event of ['focus','blur','show','hide','minimize','restore']) win.on(event, activity);
  win.webContents.on('did-finish-load', activity);
  win.on('closed', () => { clearTimeout(monitorTimer); clearTimeout(updateTimer); });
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

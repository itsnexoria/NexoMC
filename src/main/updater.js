// Auto-update from GitHub releases (packaged builds only; can be turned off in settings).
const { app } = require('electron');

function init(getWin) {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch { return; }
  if (require('../core').getSettings().autoUpdate === false) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', info => {
    const w = getWin();
    if (w && !w.isDestroyed()) w.webContents.send('log', `Update ${info.version} downloaded: it installs when you quit NexoMC.`);
  });
  autoUpdater.on('error', e => console.error('update check failed:', e.message));
  autoUpdater.checkForUpdates().catch(() => {});
}

module.exports = { init };

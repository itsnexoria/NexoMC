// System tray: show/hide, quick-launch any profile, stop game, quit.
const path = require('path');
const { Tray, Menu, nativeImage, app } = require('electron');

let tray = null;
let ctx = null;

function menuTemplate() {
  const core = require('../core');
  const win = ctx.getWin();
  const profiles = core.loadProfiles();
  const running = ctx.isRunning();
  return [
    { label: win && win.isVisible() ? 'Hide NexoMC' : 'Show NexoMC', click: () => toggle() },
    { type: 'separator' },
    ...profiles.slice(0, 12).map(p => ({
      label: `Play ${p.name}`,
      click: () => ctx.quickLaunch(p.id)
    })),
    { label: running ? 'Stop game' : 'Stop game (not running)', click: () => core.stop() },
    { type: 'separator' },
    { label: 'Quit NexoMC', click: () => { app.isQuitting = true; app.quit(); } }
  ];
}

function toggle() {
  const w = ctx.getWin();
  if (!w) return;
  if (w.isVisible() && !w.isMinimized()) w.hide(); else { w.show(); w.restore(); w.focus(); }
}

function refresh() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()));
}

function init(c) {
  ctx = c;
  let img = nativeImage.createFromPath(path.join(__dirname, '../renderer/assets/icon.png'));
  if (!img.isEmpty()) img = img.resize({ width: 18, height: 18 });
  tray = new Tray(img);
  tray.setToolTip('NexoMC');
  tray.on('click', toggle);
  tray.on('right-click', refresh);
  refresh();
  return { refresh };
}

module.exports = { init, refresh, menuTemplate };

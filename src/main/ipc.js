const fs = require('fs');
const { ipcMain, dialog } = require('electron');
const tray = require('./tray');

// Registers every IPC handler. `getWin` returns the main window.
module.exports = function registerIpc(getWin) {
  const core = () => require('../core');
  const send = (ch, d) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, d); };
  const on = (ch, fn) => ipcMain.handle(ch, (_, ...a) => fn(...a));

  on('sys:info', () => core().sysInfo());
  on('mc:versions', () => core().mcVersions());
  on('content:clean', (pid, t) => core().cleanDuplicates(pid, t));
  on('content:fixMissing', pid => core().fixMissing(pid));
  on('content:audit', pid => core().auditMods(pid));
  on('storage:info', () => core().storageInfo());
  on('storage:rmJava', m => core().removeJava(m));
  on('storage:rmVersion', v => core().removeVersion(v));
  on('storage:prepJava', m => core().prepareJava(m, send));
  on('settings:get', () => core().getSettings());
  on('settings:save', s => core().saveSettings(s));
  on('stats:get', () => core().getStats());

  on('profiles:get', () => core().loadProfiles());
  on('profiles:save', p => { const r = core().saveProfiles(p); try { tray.refresh(); } catch { /* no tray */ } return r; });
  on('profiles:new', () => core().newProfile());
  on('profiles:clone', id => core().cloneProfile(id));
  on('profiles:folder', id => core().openFolder(id));
  on('profiles:delete', (id, files) => core().deleteProfile(id, files));
  on('profiles:export', async p => {
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: `${p.name}.nexo.json`, filters: [{ name: 'NexoMC profile', extensions: ['json'] }] });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(core().sanitizeForExport(p), null, 2));
    return true;
  });
  on('profiles:import', async () => {
    const r = await dialog.showOpenDialog(getWin(), { filters: [{ name: 'NexoMC profile / bundle', extensions: ['nexopack', 'json'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    if (r.filePaths[0].endsWith('.nexopack')) return core().importBundle(r.filePaths[0]).profile;
    return core().importProfile(JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')));
  });
  on('bundle:export', async (id, saves) => {
    const p = core().getProfile(id);
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: `${p.name}.nexopack`, filters: [{ name: 'NexoMC bundle', extensions: ['nexopack'] }] });
    return r.canceled ? null : core().exportBundle(id, r.filePath, { saves: !!saves });
  });

  on('acct:list', () => core().listAccounts());
  on('acct:login', () => core().login());
  on('acct:offline', n => core().addOffline(n));
  on('acct:select', id => core().selectAccount(id));
  on('acct:remove', id => core().removeAccount(id));

  on('content:list', (id, t) => core().listContent(id, t));
  on('content:remove', (id, t, f) => core().removeContent(id, t, f));
  on('content:toggle', (id, f) => core().toggleMod(id, f));
  on('content:search', (q, t, id) => core().searchContent(q, t, id));
  on('content:install', async (id, proj, t) => {
    await core().installFor(id, proj, t, m => send('log', m));
    return core().listContent(id, t);
  });
  on('content:updateAll', id => core().updateAll(id, m => send('log', m)));

  on('import:detect', () => core().detect());
  on('import:browse', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openDirectory'], title: 'Select your .minecraft or TLauncher folder' });
    return r.canceled ? null : r.filePaths[0];
  });
  on('import:scan', d => core().scan(d));
  on('import:run', o => core().run(o, send));

  on('library:worlds', id => core().listWorlds(id));
  on('backup:list', id => core().listBackups(id));
  on('backup:restore', (id, f) => core().restoreBackup(id, f));
  on('backup:delete', (id, f) => core().deleteBackup(id, f));
  on('library:backup', (id, n) => core().backupWorld(id, n));
  on('library:shots', id => core().listScreenshots(id));
  on('library:show', (id, f) => core().showScreenshot(id, f));
  on('library:open', (id, sub) => core().openSub(id, sub));

  on('news:get', () => core().getNews());
  on('ext:open', u => core().openExternal(u));
  on('packs:search', q => core().searchPacks(q));
  on('packs:install', id => core().installPack(id, send));
  on('packs:installFile', async () => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Modrinth modpack', extensions: ['mrpack'] }] });
    return r.canceled ? null : core().installMrpack(r.filePaths[0], send);
  });
  on('doctor:run', id => core().diagnose(id));
  on('preset:apply', (id, n) => core().applyPreset(id, n));

  on('content:pickAdd', async (id, type) => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Mods and packs', extensions: ['jar', 'zip'] }] });
    return r.canceled ? null : core().addFiles(id, type, r.filePaths);
  });
  on('content:add', (id, type, paths) => core().addFiles(id, type, paths));
  on('export:pack', async id => {
    const p = core().getProfile(id);
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: `${p.name}.mrpack`, filters: [{ name: 'Modrinth modpack', extensions: ['mrpack'] }] });
    return r.canceled ? null : core().exportPack(id, r.filePath);
  });
  on('game:analyze', id => core().analyzeCrash(id));

  on('snap:list', id => core().listModSnapshots(id));
  on('snap:restore', (id, f) => core().restoreModSnapshot(id, f));
  on('updates:check', id => core().checkUpdates(id));
  on('updates:one', (id, f) => core().updateMod(id, f, m => send('log', m)));
  on('updates:all', id => core().updateOutdated(id, m => send('log', m)));
  on('fix:apply', (id, a) => core().applyFix(id, a, m => send('log', m)));
  on('tune:preview', id => { const p = core().getProfile(id); return core().javaMajorFor(p.mc).then(m => core().tune(p, m)); });
  on('conflicts:find', id => core().findConflicts(id));
  on('conflicts:fix', id => core().resolveConflicts(id));
  on('shaders:list', (id, fps) => core().listShaders(id, fps));
  on('shaders:set', (id, f) => core().setShader(id, f));
  on('collections:list', () => core().listCollections());
  on('collections:install', (id, c) => core().installCollection(id, c, send));
  on('stats:fps', (id, fps) => core().logFps(id, fps));
  on('shots:full', (id, f) => core().shotFull(id, f));
  on('shots:copy', (id, f) => core().copyShot(id, f));
  on('shots:delete', (id, f) => core().deleteShot(id, f));
  on('shots:saveAs', async (id, f) => {
    const src = core().shotPath(id, f);
    const r = await dialog.showSaveDialog(getWin(), { defaultPath: f, filters: [{ name: 'PNG image', extensions: ['png'] }] });
    if (r.canceled) return false;
    fs.copyFileSync(src, r.filePath); return true;
  });
  on('skin:get', id => core().getSkin(id));
  on('skin:pick', async (id, model) => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Skin (PNG)', extensions: ['png'] }] });
    return r.canceled ? null : core().setSkinFile(id, r.filePaths[0], model);
  });
  on('skin:cape', async id => {
    const r = await dialog.showOpenDialog(getWin(), { properties: ['openFile'], filters: [{ name: 'Cape (PNG)', extensions: ['png'] }] });
    return r.canceled ? null : core().setCapeFile(id, r.filePaths[0]);
  });
  on('skin:fetch', (id, name) => core().fetchByName(id, name));
  on('skin:model', (id, m) => core().setModel(id, m));
  on('skin:clear', (id, what) => core().clearSkin(id, what));
  on('discord:apply', () => { const st = core().getSettings(); if (st.discordRpc) core().setPresence('menu'); else core().stopPresence(); return true; });
  on('lang:list', () => {
    const dir = require('path').join(require('../core/paths').DATA, 'lang');
    try { return fs.readdirSync(dir).filter(f => f.endsWith('.json')).flatMap(f => { try { return [{ code: f.slice(0, -5), dict: JSON.parse(fs.readFileSync(require('path').join(dir, f), 'utf8')) }]; } catch { return []; } }); } catch { return []; }
  });
  on('lang:folder', () => { const d = require('path').join(require('../core/paths').DATA, 'lang'); fs.mkdirSync(d, { recursive: true }); return require('electron').shell.openPath(d); });

  on('friends:list', () => core().listFriends());
  on('friends:add', n => core().addFriend(n));
  on('friends:remove', n => core().removeFriend(n));
  on('friends:status', () => core().friendStatus());
  on('server:ping', a => core().pingServer(a));
  on('game:launch', id => core().launch(id, send));
  on('game:stop', () => core().stop());
  on('game:crash', id => core().openCrash(id));

  on('mods:graph', id => core().modGraph(id));
  on('mods:why', (id, m) => core().whyInstalled(id, m));
  on('mods:suggest', id => core().suggestions(id));
  on('serverdat:get', id => core().listServerDat(id));
  on('serverdat:save', (id, rows) => core().writeServerDat(id, rows));
  on('server:monitored', () => core().monitoredServers());
  on('server:history', (a, h) => core().serverHistory(a, h));
  on('lsrv:status', id => core().serverStatus(id));
  on('lsrv:install', (id, k) => core().installServer(id, k, (label, pct) => send('server:prog', { id, label, pct })));
  on('lsrv:start', (id, o) => core().startServer(id, send, { acceptEula: !!(o && o.acceptEula) }));
  on('lsrv:stop', id => core().stopServer(id));
  on('lsrv:cmd', (id, c) => core().serverCommand(id, c));
  on('lsrv:log', id => core().serverLog(id));
  on('lsrv:folder', id => { const d = core().serverStatus(id).dir; fs.mkdirSync(d, { recursive: true }); return require('electron').shell.openPath(d); });
  on('lsrv:props', (id, p) => core().setServerProps(id, p));
  on('lsrv:world', (id, w) => core().importServerWorld(id, w));

  on('win:maximize', () => { const w = getWin(); if (w) w.isMaximized() ? w.unmaximize() : w.maximize(); });
  on('win:close', () => getWin()?.close());
  on('win:minimize', () => getWin()?.minimize());
  on('win:restore', () => { const w = getWin(); if (w) { w.restore(); w.focus(); } });
};

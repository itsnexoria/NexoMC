// Server list editor (writes the game's servers.dat) and the server status page (player counts over time).
import { h, icon, toast, errMsg, showModal, confirmBox } from '../ui.js';
import { S, cur, persist, hooks } from '../state.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (t, a = {}, ...k) => { const e = document.createElementNS(NS, t); for (const [x, v] of Object.entries(a)) e.setAttribute(x, v); k.forEach(c => e.append(c)); return e; };

// ---------- servers.dat editor ----------
export async function openEditor() {
  const p = cur();
  let rows;
  try { rows = (await nexo.serverDat(p.id)).map(({ name, address }) => ({ name, address })); } catch (e) { return toast(errMsg(e), 'err'); }
  const box = h('div', { class: 'list sedit' });
  let dragI = null;
  const paint = () => {
    box.replaceChildren(...(rows.length ? rows.map((r, i) => {
      const row = h('div', { class: 'item', draggable: 'true' },
        h('span', { class: 'grip', title: 'Drag to reorder' }, icon('grip')),
        h('input', { class: 'input sm', value: r.name, placeholder: 'Name', oninput: e => { r.name = e.target.value; } }),
        h('input', { class: 'input sm', value: r.address, placeholder: 'address:port', oninput: e => { r.address = e.target.value; } }),
        h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0 || null, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; paint(); } }, icon('arrow-up')),
        h('button', { class: 'icon-btn', title: 'Move down', disabled: i === rows.length - 1 || null, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; paint(); } }, icon('arrow-down')),
        h('button', { class: 'icon-btn', title: 'Remove', onclick: () => { rows.splice(i, 1); paint(); } }, icon('trash')));
      row.ondragstart = e => { dragI = i; e.dataTransfer.effectAllowed = 'move'; };
      row.ondragover = e => { if (dragI != null) { e.preventDefault(); row.classList.add('dropbefore'); } };
      row.ondragleave = () => row.classList.remove('dropbefore');
      row.ondrop = e => { e.preventDefault(); if (dragI == null || dragI === i) return; const [m] = rows.splice(dragI, 1); rows.splice(i, 0, m); dragI = null; paint(); };
      return row;
    }) : [h('div', { class: 'empty' }, 'The game list is empty')]));
  };
  paint();
  const save = async () => {
    const clean = rows.filter(r => r.address.trim());
    try { rows = (await nexo.saveServerDat(p.id, clean)).map(({ name, address }) => ({ name, address })); paint(); toast(`Saved ${rows.length} server${rows.length === 1 ? '' : 's'} to servers.dat (backup: servers.dat_old)`, 'ok'); }
    catch (e) { toast(errMsg(e), 'err'); }
  };
  showModal('Game server list (servers.dat)', [
    h('small', { class: 'muted' }, 'This is the list Minecraft shows in Multiplayer. Close the game before saving, or it will overwrite your changes when it exits.'),
    box,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn ghost sm', onclick: () => { rows.push({ name: '', address: '' }); paint(); } }, icon('plus'), 'Add server'),
      h('button', { class: 'btn ghost sm', title: 'Add the servers from the launcher list', onclick: () => { for (const s of p.servers) if (!rows.some(r => r.address === s.address)) rows.push({ name: s.name, address: s.address }); paint(); } }, icon('download'), 'Add launcher servers'),
      h('button', { class: 'btn ghost sm', title: 'Copy this list into the launcher list', onclick: () => { for (const r of rows) if (r.address && !p.servers.some(s => s.address === r.address)) p.servers.push({ name: r.name || r.address, address: r.address }); persist(); hooks.play(); toast('Added to the launcher list', 'ok'); } }, icon('upload'), 'Copy to launcher list'))
  ], [{ label: 'Save to game', run: save }], 'wide');
}

// ---------- status page ----------
function timeChart(samples, key, { unit = v => String(Math.round(v)), color } = {}) {
  const W = 640, H = 170, L = 40, B = 22, T = 8, R = 8;
  const pts = samples.filter(s => s.on && s[key] != null);
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  if (pts.length < 1) { const t = svgEl('text', { x: W / 2, y: H / 2, class: 'ax', 'text-anchor': 'middle' }); t.textContent = 'Not enough samples yet'; svg.append(t); return svg; }
  const t0 = samples[0].t, t1 = samples[samples.length - 1].t || t0 + 1;
  const max = Math.max(1, ...pts.map(s => s[key])) * 1.15;
  const X = t => L + (W - L - R) * (t1 === t0 ? .5 : (t - t0) / (t1 - t0)), Y = v => T + (H - T - B) * (1 - v / max);
  for (let i = 0; i <= 3; i++) {
    const y = T + (H - T - B) * (1 - i / 3);
    svg.append(svgEl('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
    const tx = svgEl('text', { x: L - 6, y: y + 3, class: 'ax', 'text-anchor': 'end' }); tx.textContent = unit(max * i / 3); svg.append(tx);
  }
  // offline gaps: samples where the server did not answer shade the chart red
  const gap = (samples[1] ? (t1 - t0) / samples.length : 3e5) * 1.1;
  samples.forEach(s => { if (!s.on) svg.append(svgEl('rect', { x: X(s.t) - 2, y: T, width: 4, height: H - T - B, class: 'offl' })); });
  let d = '', prev = null;
  for (const s of samples) {
    if (!s.on || s[key] == null) { prev = null; continue; }
    d += `${prev && s.t - prev.t < gap * 3 ? 'L' : 'M'}${X(s.t).toFixed(1)},${Y(s[key]).toFixed(1)}`; prev = s;
  }
  if (color) svg.style.setProperty('--acc', color);
  svg.append(svgEl('path', { d, class: 'ln' }));
  pts.forEach(s => svg.append(svgEl('circle', { cx: X(s.t), cy: Y(s[key]), r: pts.length > 80 ? 1.8 : 3, class: 'dot' }, (() => { const t = svgEl('title'); t.textContent = `${new Date(s.t).toLocaleString()}: ${unit(s[key])}`; return t; })())));
  const fmtT = t => new Date(t).toLocaleString([], samples[samples.length - 1].t - samples[0].t > 864e5 * 1.5 ? { month: 'short', day: 'numeric' } : { hour: '2-digit', minute: '2-digit' });
  for (const [t, a] of [[t0, 'start'], [t1, 'end']]) { const tx = svgEl('text', { x: X(t), y: H - 6, class: 'ax', 'text-anchor': a }); tx.textContent = fmtT(t); svg.append(tx); }
  return svg;
}

export async function openStatus() {
  const p = cur();
  let addrs = [];
  try { addrs = await nexo.monitoredServers(); } catch { /* none */ }
  const mine = [...new Set([...(p.servers || []).map(s => s.address), p.server].filter(Boolean))];
  addrs = [...new Set([...mine, ...addrs])];
  if (!addrs.length) return toast('Add a server first', 'err');
  let addr = addrs[0], hours = 24;
  const name = a => (S.profiles.flatMap(x => x.servers || []).find(s => s.address === a)?.name) || a;
  const body = h('div', { class: 'statusbody' });
  const head = h('div', { class: 'row wrap' });

  const load = async () => {
    head.replaceChildren(
      h('select', { class: 'input', onchange: e => { addr = e.target.value; load(); } }, addrs.map(a => h('option', { value: a, selected: a === addr }, name(a) === a ? a : `${name(a)} - ${a}`))),
      h('div', { class: 'seg' }, [[6, '6 h'], [24, '24 h'], [168, '7 days']].map(([v, l]) => h('button', { class: v === hours ? 'on' : '', onclick: () => { hours = v; load(); } }, l))),
      h('button', { class: 'btn ghost sm', onclick: async e => { e.currentTarget.disabled = true; try { await nexo.ping(addr); } catch { /* ignore */ } load(); } }, icon('refresh'), 'Check now'));
    body.replaceChildren(h('div', { class: 'skel' }));
    let r; try { r = await nexo.serverHistory(addr, hours); } catch (e) { return body.replaceChildren(h('div', { class: 'empty' }, errMsg(e))); }
    const m = r.summary, kpi = (l, v, s) => h('div', { class: 'kpi' }, h('small', {}, l), h('b', {}, v), s ? h('small', { class: 'muted' }, s) : null);
    const last = r.samples[r.samples.length - 1];
    body.replaceChildren(
      h('div', { class: 'kpis' },
        kpi('Now', last ? (last.on ? `${last.p ?? '?'} online` : 'Offline') : '-', last ? new Date(last.t).toLocaleTimeString() : 'no data'),
        kpi('Peak players', m.peakPlayers != null ? String(m.peakPlayers) : '-', m.peakAt ? new Date(m.peakAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''),
        kpi('Average players', m.avgPlayers != null ? m.avgPlayers.toFixed(1) : '-', m.max ? `of ${m.max}` : ''),
        kpi('Uptime', m.uptime != null ? Math.round(m.uptime * 100) + '%' : '-', `${m.count} samples`),
        kpi('Avg ping', m.avgPing != null ? Math.round(m.avgPing) + ' ms' : '-')),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('users'), 'Players online')), timeChart(r.samples, 'p')),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h3', {}, icon('activity'), 'Ping (ms)')), timeChart(r.samples, 'ms', { unit: v => Math.round(v) + '' })),
      h('small', { class: 'muted' }, S.settings.serverMonitor === false ? 'Background monitoring is off (Launcher tab) - samples only come from pings you trigger.' : 'NexoMC samples every server in your profiles every 5 minutes while it is open and keeps 7 days.'));
  };
  showModal('Server status', [head, body], [], 'wide');
  load();
}

// ---------- local server (vanilla / Fabric / Paper) ----------
const lsHandlers = { log: new Set(), state: new Set(), prog: new Set() };
let lsWired = false;
const wireLs = () => { if (lsWired) return; lsWired = true; nexo.onLsrvLog(d => lsHandlers.log.forEach(f => f(d))); nexo.onLsrvState(d => lsHandlers.state.forEach(f => f(d))); nexo.onLsrvProg(d => lsHandlers.prog.forEach(f => f(d))); };

export async function openLocal() {
  wireLs();
  const p = cur(); let st;
  try { st = await nexo.lsrvStatus(p.id); } catch (e) { return toast(errMsg(e), 'err'); }
  const body = h('div', { class: 'lsrv' }), con = h('pre', { class: 'lcon' }), mine = { log: null, state: null, prog: null };
  const alive = () => document.body.contains(body);
  const addLine = l => { const stick = con.scrollTop + con.clientHeight >= con.scrollHeight - 30; con.append(l + '\n'); while (con.childNodes.length > 600) con.firstChild.remove(); if (stick) con.scrollTop = con.scrollHeight; };
  const gone = () => { for (const k of Object.keys(mine)) lsHandlers[k].delete(mine[k]); };
  mine.log = d => { if (!alive()) return gone(); if (d.id === p.id) addLine(d.line); };
  mine.state = async d => { if (!alive()) return gone(); if (d.id === p.id) { st = await nexo.lsrvStatus(p.id); paint(); } };
  for (const k of Object.keys(mine)) lsHandlers[k].add(mine[k]);
  const run = async (fn, ok) => { try { st = await fn() || st; if (ok) toast(ok, 'ok'); } catch (e) { toast(errMsg(e), 'err'); } st = await nexo.lsrvStatus(p.id).catch(() => st); paint(); };
  const up = st0 => st0.state !== 'stopped';

  const paint = () => {
    const live = up(st), pr = st.props, kindSel = h('select', { class: 'input sm' }, ...['vanilla', 'fabric', 'paper'].map(k => h('option', { value: k, selected: k === st.kind || null }, k[0].toUpperCase() + k.slice(1))));
    const prog = h('small', { class: 'muted' });
    mine.prog = d => { if (alive() && d.id === p.id) prog.textContent = `${d.label}${d.pct >= 0 ? ' ' + Math.round(d.pct * 100) + '%' : ''}`; };
    lsHandlers.prog.clear(); lsHandlers.prog.add(mine.prog);
    const field = (k, label, type = 'text', extra = {}) => h('label', { class: 'fld' }, h('small', {}, label), type === 'select'
      ? h('select', { class: 'input sm', disabled: live || null, onchange: e => { pr[k] = e.target.value; } }, ...extra.opts.map(o => h('option', { value: o, selected: String(pr[k] ?? extra.def) === o || null }, o)))
      : h('input', { class: 'input sm', type, value: pr[k] ?? extra.def ?? '', disabled: live || null, oninput: e => { pr[k] = e.target.value; } }));
    const propsBox = h('div', { class: 'lprops' },
      field('port', 'Port', 'number', { def: 25565 }), field('maxPlayers', 'Max players', 'number', { def: 20 }), field('motd', 'MOTD', 'text', { def: 'A Minecraft Server' }),
      field('gamemode', 'Game mode', 'select', { opts: ['survival', 'creative', 'adventure', 'spectator'], def: 'survival' }), field('difficulty', 'Difficulty', 'select', { opts: ['peaceful', 'easy', 'normal', 'hard'], def: 'easy' }),
      field('onlineMode', 'Online mode', 'select', { opts: ['true', 'false'], def: 'true' }));
    const worldSel = h('select', { class: 'input sm' }, ...st.worlds.map(w => h('option', { value: w }, w)));
    body.replaceChildren(...[
      h('div', { class: 'row', style: 'gap:8px;align-items:center' }, h('span', { class: 'chip ' + (st.state === 'running' ? 'ok' : '') }, st.state), st.installed ? h('small', { class: 'muted' }, `${st.kind} ${st.serverMc}`) : h('small', { class: 'muted' }, `Minecraft ${st.mc}`), prog),
      !st.installed
        ? h('div', { class: 'row', style: 'gap:8px;margin:10px 0' }, kindSel, h('button', { class: 'btn', onclick: () => run(() => nexo.lsrvInstall(p.id, kindSel.value), 'Server installed') }, icon('download'), 'Install server'),
          h('small', { class: 'muted' }, 'Downloads the official server for this profile\'s Minecraft version.'))
        : h('div', { class: 'row', style: 'gap:8px;margin:10px 0;flex-wrap:wrap' },
          live ? h('button', { class: 'btn danger', onclick: () => nexo.lsrvStop(p.id) }, 'Stop')
            : h('button', { class: 'btn', onclick: async () => {
              let acceptEula = st.eula;
              if (!acceptEula) { const ok = await confirmBox('Minecraft EULA', 'Running a server means you agree to the Minecraft EULA (https://aka.ms/MinecraftEULA).', { okLabel: 'I agree', danger: false }); if (!ok) return; acceptEula = true; }
              await run(() => nexo.lsrvStart(p.id, { acceptEula })); } }, icon('play'), 'Start'),
          h('button', { class: 'btn ghost sm', onclick: () => { navigator.clipboard.writeText('localhost:' + (pr.port || 25565)); toast('Address copied', 'ok'); } }, icon('copy'), 'localhost:' + (pr.port || 25565)),
          h('button', { class: 'btn ghost sm', onclick: () => nexo.lsrvFolder(p.id) }, icon('folder-open'), 'Folder'),
          h('button', { class: 'btn ghost sm', title: 'Show it in this profile\'s server list', onclick: () => {
            const addr = 'localhost:' + (pr.port || 25565);
            if (!p.servers.some(x => x.address === addr)) { p.servers.push({ name: 'My local server', address: addr }); persist(); hooks.all(); }
            toast('Added to your server list', 'ok'); } }, icon('plus'), 'Add to my servers'),
          live ? null : h('button', { class: 'btn ghost sm', onclick: () => run(() => nexo.lsrvProps(p.id, pr), 'Saved') }, 'Save settings'),
          live ? null : h('button', { class: 'btn ghost sm', onclick: async () => { if (await confirmBox('Reinstall server', 'Download the server jar again? Worlds and settings are kept.', { okLabel: 'Reinstall', danger: false })) run(() => nexo.lsrvInstall(p.id, kindSel.value)); } }, 'Reinstall')),
      st.installed ? propsBox : null,
      st.installed && !live && st.worlds.length ? h('div', { class: 'row', style: 'gap:8px;margin:8px 0;align-items:center' }, h('small', { class: 'muted' }, 'Use a world from this profile'), worldSel,
        h('button', { class: 'btn ghost sm', onclick: async () => { if (!st.hasWorld || await confirmBox('Replace server world', 'The current server world is kept as "world.old".', { okLabel: 'Import', danger: false })) run(() => nexo.lsrvWorld(p.id, worldSel.value), 'World copied'); } }, 'Import')) : null,
      st.installed ? h('div', {}, con, h('input', { class: 'input sm', placeholder: live ? 'Type a command and press Enter' : 'Start the server to send commands', disabled: !live || null, onkeydown: async e => { if (e.key !== 'Enter' || !e.target.value.trim()) return; const v = e.target.value; e.target.value = ''; try { addLine('> ' + v); await nexo.lsrvCmd(p.id, v); } catch (er) { toast(errMsg(er), 'err'); } } })) : null].filter(Boolean));
  };
  paint();
  nexo.lsrvLog(p.id).then(ls => { con.textContent = ls.join('\n') + (ls.length ? '\n' : ''); con.scrollTop = con.scrollHeight; }).catch(() => {});
  showModal('Local server - ' + p.name, [body], [], 'wide');
}

require('./helper');
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const src = p => fs.readFileSync(path.join(__dirname, '..', 'src', p), 'utf8');
const core = require('../src/core');

test('every core().X used by ipc.js exists', () => {
  const names = [...new Set([...src('main/ipc.js').matchAll(/core\(\)\.(\w+)/g)].map(m => m[1]))];
  assert.deepStrictEqual(names.filter(n => typeof core[n] !== 'function'), []);
});

test('preload channels all have an ipc handler', () => {
  const used = new Set([...src('preload/preload.js').matchAll(/call\('([^']+)'/g)].map(m => m[1]));
  const handled = new Set([...src('main/ipc.js').matchAll(/\bon\('([^']+)'/g)].map(m => m[1]));
  assert.deepStrictEqual([...used].filter(c => !handled.has(c)), []);
});

test('renderer only calls nexo methods that preload exposes', () => {
  const exposed = new Set([...src('preload/preload.js').matchAll(/^\s+(\w+):/gm)].map(m => m[1]));
  const bad = new Set();
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/(?<![\w'"])nexo\.(\w+)/g)) if (!exposed.has(m[1])) bad.add(m[1] + ' in ' + path.relative(path.join(__dirname, '..'), p)); } };
  walk(path.join(__dirname, '..', 'src', 'renderer', 'js'));
  assert.deepStrictEqual([...bad], []);
});

test('every icon("name") used in the renderer exists', () => {
  const ic = src('renderer/js/icons.js');
  const ui = src('renderer/js/ui.js');
  const known = new Set([...ic.matchAll(/^\s*["']?([\w-]+)["']?\s*:/gm)].map(m => m[1]));
  for (const m of ui.match(/const ALIAS = \{[^}]*\}/)[0].matchAll(/['"]?([\w-]+)['"]?\s*:/g)) known.add(m[1]);
  known.add('play'); known.add('stop');
  const bad = new Set();
  const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p); else if (f.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\bicon\('([\w-]+)'/g)) if (!known.has(m[1])) bad.add(m[1] + ' in ' + f.name); } };
  walk(path.join(__dirname, '..', 'src', 'renderer', 'js'));
  assert.deepStrictEqual([...bad], []);
});

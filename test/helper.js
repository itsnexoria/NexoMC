// Lets core modules load under plain node (no Electron, optional npm deps stubbed).
const M = require('module'), o = M._load;
const stub = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? undefined : stub), apply: () => stub });
M._load = function (r, ...a) {
  if (r === 'electron') return new Proxy({}, { get: (t, k) => (k === 'app' ? { getPath: () => require('os').tmpdir() + '/nexo-test', getVersion: () => '0', isPackaged: false } : stub) });
  if (!r.startsWith('.') && !r.startsWith('/') && !M.builtinModules.includes(r.replace('node:', ''))) { try { return o.call(this, r, ...a); } catch { return stub; } }
  return o.call(this, r, ...a);
};

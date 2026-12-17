// Syntax-checks every source file (what CI runs before the tests).
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
let bad = 0;
for (const f of walk(path.join(__dirname, '..', 'src')).filter(f => f.endsWith('.js'))) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status) { bad++; console.error(r.stderr); }
}
process.exit(bad ? 1 : 0);

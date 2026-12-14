const { app } = require('electron');
const path = require('path');

const DATA = app.getPath('userData');
const ROOT = path.join(DATA, 'minecraft');

module.exports = {
  DATA,
  ROOT,
  RUNTIME: path.join(DATA, 'runtime'),
  file: name => path.join(DATA, name),
  instDir(id) {
    if (!/^[\w-]+$/.test(id)) throw new Error('bad profile id');
    return path.join(ROOT, 'instances', id);
  }
};

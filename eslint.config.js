const globals = require('globals');
const rules = { 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }], 'no-empty': ['warn', { allowEmptyCatch: true }], 'no-dupe-keys': 'error', 'no-unreachable': 'error', eqeqeq: ['warn', 'smart'] };
module.exports = [
  { ignores: ['node_modules/**', 'dist/**'] },
  { files: ['src/main/**', 'src/core/**', 'src/preload/**', 'test/**', 'scripts/**', 'eslint.config.js'], languageOptions: { sourceType: 'commonjs', ecmaVersion: 2023, globals: { ...globals.node } }, rules },
  { files: ['src/renderer/**/*.js'], languageOptions: { sourceType: 'module', ecmaVersion: 2023, globals: { ...globals.browser, nexo: 'readonly' } }, rules }
];

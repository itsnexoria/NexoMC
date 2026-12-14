const { shell } = require('electron');
const { getJSON } = require('./util');

const BASE = 'https://launchercontent.mojang.com';

async function getNews() {
  try {
    const j = await getJSON(`${BASE}/v2/javaPatchNotes.json`);
    return (j.entries || []).slice(0, 10).map(e => ({
      title: e.title, version: e.version, type: e.type, text: e.shortText || '',
      image: e.image?.url ? (e.image.url.startsWith('http') ? e.image.url : BASE + e.image.url) : ''
    }));
  } catch { return []; }
}

function openExternal(url) {
  if (!/^https:\/\//.test(url)) throw new Error('bad url');
  return shell.openExternal(url);
}

module.exports = { getNews, openExternal };

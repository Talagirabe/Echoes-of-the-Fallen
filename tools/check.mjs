import { readFile, readdir, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const scripts = ['game.js'];
for (const folder of ['src','v8']) {
  for (const file of await readdir(folder,{recursive:true})) if (file.endsWith('.js')) scripts.push(folder+'/'+file.replaceAll('\\','/'));
}
const html = await readFile('index.html', 'utf8');
const legacy = await readFile('legacy.html','utf8');
const map = JSON.parse(legacy.match(/<script type="importmap">\s*([^<]+)<\/script>/)[1]);
if (!map.imports.three.startsWith('https://')) throw new Error('Three.js CDN is missing');
for (const entry of [html,legacy]) for (const path of entry.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) await access(path[1]);
for (const script of scripts) {
  const check = spawnSync(process.execPath, ['--check', script], { stdio: 'inherit' });
  if (check.status !== 0) process.exit(1);
  const source = await readFile(script, 'utf8');
  for (const entry of source.matchAll(/(?:from\s+|import\()'([^']+)'/g)) {
    const name = entry[1];
    if (name.startsWith('.')) await access(new URL(name, new URL('../' + script, import.meta.url)));
    else if (!(name in map.imports)) throw new Error('Missing import map entry: ' + name);
  }
}
console.log('Static build checked: HTML entry, stylesheet, import map and ' + scripts.length + ' JavaScript modules.');

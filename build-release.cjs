const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = __dirname;
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const files = ['index.html','roll-studio.js','roll-studio.css','pwa.js','pwa.css',
  'updates.js','sw.js','manifest.webmanifest','taproll-180.png','taproll-192.png','taproll-512.png'];
const normalizeIndex = text => text
  .replace(/(<meta name="taproll-release" content=")[^"]*(">)/, '$1dev$2')
  .replace(/(\.(?:js|css))\?v=[a-f0-9]+/g, '$1');
const normalizeWorker = text => text.replace(/taproll-shell-[a-zA-Z0-9_-]+/, 'taproll-shell-dev');
const hash = crypto.createHash('sha256');
for (const file of files) {
  let bytes = fs.readFileSync(path.join(root, file));
  if (file === 'index.html') bytes = Buffer.from(normalizeIndex(bytes.toString()));
  if (file === 'sw.js') bytes = Buffer.from(normalizeWorker(bytes.toString()));
  hash.update(file).update('\0').update(bytes).update('\0');
}
const version = hash.digest('hex').slice(0, 20);
let html = normalizeIndex(read('index.html'));
if (!html.includes('name="taproll-release"')) throw Error('Missing release marker');
html = html.replace('name="taproll-release" content="dev"', 'name="taproll-release" content="'+version+'"');
html = html.replace(/(\b(?:src|href)="(?:\.\/|\/)?[a-zA-Z0-9.-]+\.(?:js|css))"/g, '$1?v='+version+'"');
fs.writeFileSync(path.join(root,'index.html'), html);
fs.writeFileSync(path.join(root,'sw.js'), normalizeWorker(read('sw.js')).replace('taproll-shell-dev','taproll-shell-'+version));
fs.writeFileSync(path.join(root,'release.json'), JSON.stringify({version})+'\n');
console.log('TapRoll release '+version);

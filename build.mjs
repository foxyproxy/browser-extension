/* eslint-disable no-console */

import {readFile, rename, copyFile} from 'node:fs/promises';
import {zip} from 'zip-a-folder';

const str = await readFile('./src/manifest.json', 'utf8');
const v = JSON.parse(str).version;

const f1 = `./foxyproxy-${v}.zip`;
const f2 = `./foxyproxy-basic-${v}.zip`;

const exclude = [
  // dot-files (.env, .DS_Store, …)
  '**/.*',
  // dot-directories (.git, .vscode, …) and their contents
  '**/.*/**',
  'manifest-basic.json',
];

await zip('./src', f1, {exclude})
  .then(console.log)
  .catch(console.error);

// cache manifest.json
await copyFile('./src/manifest.json', './src/.manifest.json');
// copy manifest-basic.json
await copyFile('./src/manifest-basic.json', './src/manifest.json');

await zip('./src', f2, {exclude})
  .then(console.log)
  .catch(console.error);

// restore cached file
await rename('./src/.manifest.json', './src/manifest.json');
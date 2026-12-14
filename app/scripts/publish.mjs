// Copies the build in app/dist to the repository root, which GitHub Pages serves.
// The previous build is removed first; data/, scripts/, app/ and the docs are not touched.
import { cpSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const app = resolve(import.meta.dirname, '..');
const root = resolve(app, '..');
const dist = resolve(app, 'dist');
for (const p of ['assets', 'index.html', 'sw.js', 'manifest.webmanifest', 'icons']) rmSync(resolve(root, p), { recursive: true, force: true });
for (const name of readdirSync(dist)) cpSync(resolve(dist, name), resolve(root, name), { recursive: true });

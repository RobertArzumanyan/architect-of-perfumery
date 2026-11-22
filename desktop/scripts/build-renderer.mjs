/**
 * Builds the renderer of the desktop app = the SAME frontend (website + Admin Panel) with the project's own Vite
 * config, into desktop/renderer. No desktop fork of the UI: desktop-only behaviour switches on at runtime when the
 * preload bridge (window.aopDesktop) is present.
 * Requires the frontend dependencies to be installed once: `npm install` in ../frontend.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const frontend = resolve(here, '..', '..', 'frontend');
const out = resolve(here, '..', 'renderer');
const viteBin = join(frontend, 'node_modules', 'vite', 'bin', 'vite.js');
if (!existsSync(viteBin)) {
  console.error('\n[desktop] The frontend dependencies are missing. Run "npm install" in the frontend folder first.\n');
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
const r = spawnSync(process.execPath, [viteBin, 'build', '--outDir', out, '--emptyOutDir', '--base', '/'], { cwd: frontend, stdio: 'inherit', env: { ...process.env, VITE_API_URL: '' } });
if (r.status !== 0) process.exit(r.status || 1);
console.log(`[desktop] renderer built → ${out}`);

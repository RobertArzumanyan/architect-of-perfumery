/**
 * PREVIEW build for local QA in environments without npm access: bundles src/ with esbuild using the real
 * react-router v6.28 sources (git checkout at RR_SRC). The product build is `npm run build` (Vite).
 */
import * as esbuild from '/opt/npm-tools/node_modules/esbuild/lib/main.js';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const G = '/home/claude/.npm-global/lib/node_modules';
const out = path.join(root, 'tools/preview/dist');
fs.mkdirSync(out, { recursive: true });
const alias = {
  name: 'alias',
  setup(b) {
    const RR = process.env.RR_SRC || '/home/claude/remix-run/react-router/packages';
    b.onResolve({ filter: /^react-router-dom$/ }, () => ({ path: `${RR}/react-router-dom/index.tsx` }));
    b.onResolve({ filter: /^react-router$/ }, () => ({ path: `${RR}/react-router/index.ts` }));
    b.onResolve({ filter: /^@remix-run\/router$/ }, () => ({ path: `${RR}/router/index.ts` }));
    b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: require.resolve(a.path) }));
    b.onResolve({ filter: /^zod$/ }, () => ({ path: '/opt/npm-tools/node_modules/zod/index.js' }));
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: path.resolve(a.resolveDir, a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: fs.readFileSync(a.path, 'utf8'), loader: 'text' }));
  },
};
import { createRequire } from 'node:module';
const require = createRequire(`${G}/`);
const r = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.jsx')], bundle: true, outdir: out, format: 'esm', splitting: true,
  jsx: 'automatic', loader: { '.js': 'jsx', '.png': 'file', '.jpg': 'file', '.svg': 'file', '.woff': 'file', '.module.css': 'local-css', '.css': 'css' },
  define: { 'import.meta.env.VITE_API_URL': '""', 'process.env.NODE_ENV': '"development"', __DEV__: 'true' }, plugins: [alias], logLevel: 'warning', metafile: true,
  assetNames: 'assets/[name]-[hash]', publicPath: '/dist/',
});
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify(Object.keys(r.metafile.outputs)));
console.log('built', Object.keys(r.metafile.outputs).length, 'files');

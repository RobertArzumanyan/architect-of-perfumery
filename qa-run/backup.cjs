// Local-only backup of the configured database. Refuses any non-local host. Never prints the password.
'use strict';
const path = require('path'); const fs = require('fs'); const { spawnSync } = require('child_process');
const backend = path.resolve(__dirname, '..', 'backend');
require(path.join(backend, 'node_modules', 'dotenv')).config({ path: path.join(backend, '.env') });
const u = new URL(process.env.DATABASE_URL);
const host = u.hostname.replace(/^\[|\]$/g, '');
const db = decodeURIComponent(u.pathname.slice(1));
console.log(`NODE_ENV=${process.env.NODE_ENV} host=${host} port=${u.port || 5432} database=${db} user=${decodeURIComponent(u.username)}`);
if (!['localhost', '127.0.0.1', '::1'].includes(host)) { console.error('ABORT: database host is not local'); process.exit(2); }
if (process.env.NODE_ENV === 'production') { console.error('ABORT: NODE_ENV=production'); process.exit(2); }
let bin = null;
const w = spawnSync('where', ['pg_dump'], { encoding: 'utf8', shell: true });
if (w.status === 0) bin = path.dirname(w.stdout.split(/\r?\n/)[0].trim());
else {
  const base = 'C:\\Program Files\\PostgreSQL';
  const vers = fs.existsSync(base) ? fs.readdirSync(base).filter((v) => fs.existsSync(path.join(base, v, 'bin', 'pg_dump.exe'))).sort((a, b) => parseFloat(b) - parseFloat(a)) : [];
  if (vers.length) bin = path.join(base, vers[0], 'bin');
}
if (!bin) { console.error('ABORT: pg_dump not found (PATH or C:\\Program Files\\PostgreSQL\\<ver>\\bin)'); process.exit(3); }
const exe = (n) => `"${path.join(bin, n)}"`;
const env = { ...process.env, PGPASSWORD: decodeURIComponent(u.password) };
const args = ['-h', host, '-p', String(u.port || 5432), '-U', decodeURIComponent(u.username)];
const ver = spawnSync(exe('psql.exe'), [...args, '-d', db, '-Atc', '"select version(); select inet_server_addr(); select count(*) from aop_meta.schema_migrations"'], { env, encoding: 'utf8', shell: true });
console.log('server:', (ver.stdout || ver.stderr).trim().replace(/\r?\n/g, ' | '));
fs.mkdirSync(path.join(__dirname, 'backups'), { recursive: true });
const ts = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join(__dirname, 'backups', `${db}-before-migrate-${ts}.dump`);
const r = spawnSync(exe('pg_dump.exe'), [...args, '-d', db, '-Fc', '-f', `"${out}"`], { env, encoding: 'utf8', shell: true });
if (r.status !== 0) { console.error('ABORT: pg_dump failed:', r.stderr); process.exit(4); }
const list = spawnSync(exe('pg_restore.exe'), ['--list', `"${out}"`], { encoding: 'utf8', shell: true });
const entries = (list.stdout || '').split(/\r?\n/).filter((l) => l && !l.startsWith(';')).length;
if (list.status !== 0 || entries === 0) { console.error('ABORT: backup unreadable'); process.exit(5); }
console.log(`BACKUP OK ${out} (${fs.statSync(out).size} bytes, ${entries} entries)`);

'use strict';
/** Image upload storage: type-checked, re-encoded with sharp (strips metadata/payloads), size-limited. */
const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
// sharp is a native module: load it on first upload so a missing/foreign-platform binary
// cannot stop the whole API from starting (it only affects image uploads).
let sharpLib;
function sharp(...args) {
  if (!sharpLib) {
    try { sharpLib = require('sharp'); } catch (e) { throw Object.assign(new Error('Image processing (sharp) is not installed for this platform: run npm install in backend/'), { cause: e }); }
  }
  return sharpLib(...args);
}
const env = require('../../config/env');
const { one } = require('../../database/db');
const { E } = require('../../utils/errors');

const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp']);

async function storeImage(file, userId, { altEn, altHy } = {}) {
  if (!ALLOWED.has(file.mimetype)) throw E.badRequest('UNSUPPORTED_IMAGE_TYPE');
  let img;
  img = sharp(file.buffer, { failOn: 'error' }).rotate();
  try { await img.metadata(); } catch { throw E.badRequest('INVALID_IMAGE'); }
  const out = await img.resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
  const name = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.webp`;
  const full = path.resolve(env.UPLOAD_DIR, name);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, out.data);
  const row = await one(null, `INSERT INTO media (url, mime, width, height, alt_en, alt_hy, source, uploaded_by)
                    VALUES ($1,'image/webp',$2,$3,$4,$5,'upload',$6) RETURNING *`,
  [`/uploads/${name}`, out.info.width, out.info.height, altEn || null, altHy || null, userId]);
  return { ...row, size_bytes: out.data.length };
}

/** Removes an uploaded file (only /uploads/…, resolved inside UPLOAD_DIR). */
async function removeFile(url) {
  if (!/^\/uploads\/[A-Za-z0-9_\-/]+\.[a-z0-9]+$/.test(url)) return;
  const root = path.resolve(env.UPLOAD_DIR);
  const full = path.resolve(root, url.replace(/^\/uploads\//, ''));
  if (!full.startsWith(root + path.sep)) return;
  await fs.unlink(full);
}

module.exports = { storeImage, removeFile };

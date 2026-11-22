/* Generates build/icon.png (512) and build/icon.ico (16–256, PNG-compressed entries) from the brand logo.
   Run once with: node scripts/make-icons.cjs (needs the "sharp" package, already used by the backend). */
const fs = require('fs');
const path = require('path');
const sharp = require(process.env.SHARP_PATH || 'sharp');
const root = path.join(__dirname, '..');
const logo = path.join(root, 'src', 'splash', 'logo-white.png');

async function render(size) {
  const r = Math.round(size * 0.22);
  const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5443"/><stop offset="1" stop-color="#13241f"/></linearGradient></defs>
    <rect width="${size}" height="${size}" rx="${r}" ry="${r}" fill="url(#g)"/>
    <rect x="${size * 0.06}" y="${size * 0.06}" width="${size * 0.88}" height="${size * 0.88}" rx="${r * 0.8}" fill="none" stroke="#c9a96e" stroke-opacity=".55" stroke-width="${Math.max(1, size * 0.012)}"/></svg>`);
  const lh = Math.round(size * 0.68);
  const mark = await sharp(logo).resize({ height: lh, fit: 'inside' }).toBuffer();
  const meta = await sharp(mark).metadata();
  return sharp(bg).composite([{ input: mark, left: Math.round((size - meta.width) / 2), top: Math.round((size - meta.height) / 2) }]).png().toBuffer();
}

function ico(pngs) {
  const header = Buffer.alloc(6); header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(([size, buf], i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o); dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3); dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(buf.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += buf.length;
  });
  return Buffer.concat([header, dir, ...pngs.map(([, b]) => b)]);
}

(async () => {
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), await render(512));
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico(await Promise.all(sizes.map(async (s) => [s, await render(s)]))));
  console.log('icons written');
})();

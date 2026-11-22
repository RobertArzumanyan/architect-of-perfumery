/** Builds CSS text from validated editor data (the backend whitelists every property and value). */
const SAFE = /^[#A-Za-z0-9 .,%'"()\-+/]{1,160}$/;
const MEDIA = /^\/(uploads|assets)\/[A-Za-z0-9_.\-/]{1,200}$/;
const ok = (v) => typeof v === 'string' && SAFE.test(v) && !/url\s*\(|expression|\\/i.test(v);
const sel = (s) => s.replace(/["\\]/g, '');

export const CSS_PROPS = {
  color: 'color', fontFamily: 'font-family', fontSize: 'font-size', fontWeight: 'font-weight', textAlign: 'text-align',
  lineHeight: 'line-height', letterSpacing: 'letter-spacing', textTransform: 'text-transform', fontStyle: 'font-style',
  backgroundColor: 'background-color', borderColor: 'border-color', borderWidth: 'border-width', borderStyle: 'border-style',
  borderRadius: 'border-radius', boxShadow: 'box-shadow', padding: 'padding', margin: 'margin',
  objectFit: 'object-fit', objectPosition: 'object-position', width: 'width', height: 'height', opacity: 'opacity',
};
const HOVER = { hoverColor: 'color', hoverBackgroundColor: 'background-color', hoverBorderColor: 'border-color' };

/** tokens: { all, regular, christmas } → :root / [data-theme] blocks. Regular never leaks into Christmas and vice versa. */
export function tokensCss(tokens) {
  if (!tokens) return '';
  const block = (selector, set) => {
    const decl = Object.entries(set || {}).filter(([k, v]) => /^--[a-z0-9-]{1,40}$/.test(k) && ok(v)).map(([k, v]) => `${k}:${v};`).join('');
    return decl ? `${selector}{${decl}}` : '';
  };
  return [block(':root', tokens.all), block(":root[data-theme='regular'],[data-theme='regular']", tokens.regular), block(":root[data-theme='christmas'],[data-theme='christmas']", tokens.christmas)].join('\n');
}

function targetSelector(target) {
  const [kind, ...rest] = target.split(':'); const id = sel(rest.join(':'));
  if (kind === 'text') return `[data-cms-key="${id}"]`;
  if (kind === 'img') return `img[data-cms-img="${id}"]`;
  if (kind === 'section') return `[data-cms-section="${id}"]:not(.cms-contents),[data-cms-section="${id}"].cms-contents>*`;
  return null;
}

/** styles: { "<scope>|<target>": {prop: value} } → rules (!important: must beat inline Figma positioning styles). */
export function stylesCss(styles) {
  const out = [];
  for (const [k, props] of Object.entries(styles || {})) {
    const [scope, ...t] = k.split('|');
    const base = targetSelector(t.join('|'));
    if (!base) continue;
    const pre = scope === 'regular' || scope === 'christmas' ? `[data-theme='${scope}'] ` : '';
    const withScope = (s) => s.split(',').map((x) => pre + x).join(',');
    const decl = []; const hover = [];
    for (const [p, v] of Object.entries(props || {})) {
      if (p === 'backgroundImage') { if (MEDIA.test(v)) decl.push(`background-image:url("${v}") !important;background-size:cover !important;background-position:center !important;`); continue; }
      if (!ok(v)) continue;
      if (CSS_PROPS[p]) decl.push(`${CSS_PROPS[p]}:${v} !important;`);
      else if (HOVER[p]) hover.push(`${HOVER[p]}:${v} !important;`);
    }
    if (decl.length) out.push(`${withScope(base)}{${decl.join('')}}`);
    if (hover.length) out.push(`${withScope(base).split(',').map((x) => `${x}:hover`).join(',')}{${hover.join('')}}`);
  }
  return out.join('\n');
}

/** Static knowledge the editor needs: public pages, design tokens (parsed from tokens.css itself), fonts. */
import tokensSource from '../../../styles/tokens.css?raw';
import en from '../../../i18n/locales/en.json';
import hy from '../../../i18n/locales/hy.json';
import ru from '../../../i18n/locales/ru.json';

export const DICTS = { en, hy, ru };
export const LOCALES = [['hy', 'Հայ'], ['en', 'EN'], ['ru', 'RU']];

/** Public pages that can be previewed and edited (paths without the /hy or /ru prefix). */
export const PAGES = [
  { group: 'Հիմնական', items: [['/', 'Գլխավոր (Home)'], ['/shop', 'Խանութ (Shop)'], ['/laboratory', 'Լաբորատորիա'], ['/booking', 'Ամրագրում (Booking)'], ['/gift-card', 'Նվեր քարտ']] },
  { group: 'Բովանդակային էջեր', items: [['/maison-de-parfum', 'Maison de Parfum'], ['/architect-of-perfumery', 'Architect of Perfumery'], ['/iaapf', 'IAAPF'], ['/arsenyan', 'Arsenyan']] },
  { group: 'Քաղաքականություններ', items: [['/policies/delivery', 'Առաքում'], ['/policies/purchase', 'Գնում'], ['/policies/privacy', 'Գաղտնիություն'], ['/policies/returns', 'Վերադարձ'], ['/policies/terms', 'Պայմաններ'], ['/policies/gift-card', 'Նվեր քարտի քաղաքականություն']] },
  { group: 'Հաշիվ և գնումներ', items: [['/cart', 'Զամբյուղ'], ['/checkout', 'Պատվիրում'], ['/login', 'Մուտք'], ['/register', 'Գրանցում'], ['/account', 'Անձնական էջ']] },
];

/** CSS variable defaults per theme, read from the real tokens.css (single source of truth). */
function parseTokens(src) {
  const out = { regular: {}, christmas: {}, all: {} };
  const blocks = src.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || [];
  for (const b of blocks) {
    const [head, body] = b.split('{');
    const target = /christmas/.test(head) ? 'christmas' : /regular/.test(head) ? 'regular' : /^\s*:root\s*$/.test(head.trim()) ? 'all' : null;
    if (!target) continue;
    for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) out[target][m[1]] = m[2].trim();
  }
  return out;
}
export const TOKEN_DEFAULTS = parseTokens(tokensSource);

export const TOKEN_GROUPS = [
  { title: 'Բրենդային գույներ', hint: 'Կոճակներ, ակտիվ հղումներ, շեշտադրումներ', tokens: [['--c-primary', 'Հիմնական (Primary)'], ['--c-primary-2', 'Երկրորդային (Secondary)'], ['--c-accent', 'Շեշտադրման (Accent)'], ['--c-cta-text', 'Հղումների գույն'], ['--c-nav-active', 'Ակտիվ մենյու']] },
  { title: 'Ֆոներ', hint: 'Էջի, քարտերի և բաժինների ֆոներ', tokens: [['--c-page', 'Էջի ֆոն'], ['--c-surface', 'Քարտեր / դաշտեր'], ['--c-surface-alt', 'Երկրորդային ֆոն'], ['--c-tint', 'Կանաչավուն բաժիններ'], ['--c-sand', 'Բեժ բլոկներ'], ['--c-header', 'Վերնագոտի (Header)'], ['--c-footer', 'Ստորագիր (Footer)'], ['--c-hero-bg', 'Էջի վերնագրի ֆոն'], ['--c-summary', 'Ամփոփման բլոկներ']] },
  { title: 'Տեքստի գույներ', tokens: [['--c-text', 'Հիմնական տեքստ'], ['--c-muted', 'Լրացուցիչ տեքստ'], ['--c-faint', 'Թույլ տեքստ'], ['--c-on-dark', 'Տեքստ մուգ ֆոնի վրա'], ['--c-on-dark-muted', 'Լրացուցիչ մուգ ֆոնի վրա'], ['--c-hero-text', 'Էջի վերնագրի տեքստ']] },
  { title: 'Կոճակներ', tokens: [['--c-checkout-btn', 'Պատվիրելու կոճակ'], ['--c-checkout-btn-text', 'Պատվիրելու կոճակի տեքստ']] },
  { title: 'Եզրագծեր', tokens: [['--c-line', 'Բարակ գծեր'], ['--c-line-strong', 'Ընդգծված գծեր'], ['--c-input-border', 'Դաշտերի եզրագիծ']] },
  { title: 'Վիճակներ', tokens: [['--c-success', 'Հաջողություն'], ['--c-warning', 'Զգուշացում'], ['--c-danger', 'Սխալ']] },
];
export const FONT_TOKENS = [['--font', 'Հիմնական տառատեսակ'], ['--font-serif', 'Վերնագրերի տառատեսակ']];
export const FONTS = [
  ["'Noto Sans Armenian', system-ui, sans-serif", 'Noto Sans Armenian'],
  ["'Noto Serif Armenian', Georgia, serif", 'Noto Serif Armenian'],
  ['Georgia, serif', 'Georgia'], ['system-ui, sans-serif', 'System UI'], ["'Helvetica Neue', Arial, sans-serif", 'Helvetica / Arial'],
];

/** All built-in text keys (theme variants "key@christmas" are edited through the Christmas scope). */
export const TEXT_KEYS = Object.keys(en).filter((k) => !k.includes('@')).sort();

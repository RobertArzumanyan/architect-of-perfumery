/** Money is integer AMD, displayed as in Figma: "12 500 ֏" (thin grouping with a space). */
export const formatAmd = (n) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ֏`;

const HY_MONTHS = ['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];
const HY_MONTHS_TITLE = HY_MONTHS.map((m) => m[0].toUpperCase() + m.slice(1));
const TZ = 'Asia/Yerevan';

function parts(d) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  return Object.fromEntries(f.formatToParts(new Date(d)).map((p) => [p.type, p.value]));
}
/** Figma date format "00.00.0000" */
export const formatDate = (d) => { if (!d) return ''; const p = parts(d); return `${p.day}.${p.month}.${p.year}`; };
export const formatTime = (d) => { const p = parts(d); return `${p.hour}:${p.minute}`; };
/** "17 դեկտեմբեր 2026" / "17 December 2026" (Figma 17/18) */
export function formatLongDate(d, locale) {
  const p = parts(d);
  if (locale === 'hy') return `${Number(p.day)} ${HY_MONTHS[Number(p.month) - 1]} ${p.year}`;
  if (locale === 'ru') return new Intl.DateTimeFormat('ru-RU', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d)).replace(/\s*г\.$/, '');
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d));
}
/** "Դեկտեմբեր 2026" / "December 2026" (Figma 15 calendar title) */
export function formatMonth(year, month, locale) {
  if (locale === 'hy') return `${HY_MONTHS_TITLE[month - 1]} ${year}`;
  if (locale === 'ru') { const s = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1))); return `${s[0].toUpperCase()}${s.slice(1)} ${year}`; }
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
}
export const cx = (...a) => a.filter(Boolean).join(' ');

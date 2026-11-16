/** 10 Architect Maison de Parfum — Figma 7:25710 (1440×3988) / 7:32037 (390×5142), header and footer excluded. */
import { Page, Rect, Img, Text, LinkTo, hs, cx } from './kit';
import { useApi } from '../../../hooks/useApi';
import { publicApi } from '../../../services/endpoints';
import { useI18n } from '../../../i18n';
import { Link } from 'react-router-dom';
import { at } from '../../../sections/home/layout';
import labPhoto from '../../../assets/figma/photos/lab.jpg';
import shelfPhoto from '../../../assets/figma/photos/lab-shelf.jpg';

const H_BOTTLES = { d: [[162, 304, 176, 426], [324, 372, 163, 358], [459, 483, 205, 247]], m: [[83, 128, 83, 202], [164, 161, 77, 169], [232, 213, 97, 117]] };
const TILES = {
  box: { d: [[72, 2667, 419, 420], [511, 2667, 419, 420], [949, 2667, 419, 420]], m: [[20, 2633, 350, 420], [20, 3119, 350, 420], [20, 3605, 350, 420]] },
  bottle: { d: [[219, 2745, 124, 302], [652, 2745, 137, 302], [1064, 2820, 189, 227]], m: [[133, 2711, 124, 302], [126, 3197, 137, 302], [100, 3758, 189, 227]] },
  name: { d: [[72, 3097], [511, 3097], [949, 3097]], m: [[20, 3063], [20, 3549], [20, 4035]] },
  colors: ['#e4d7c3', '#f7f5f0', '#1f3d2f'],
};

export default function Maison({ body }) {
  const { href, locale } = useI18n();
  const { data: cols } = useApi(`collections:${locale}`, () => publicApi.collections());
  const h = body.hero || {}; const ph = body.philosophy || {}; const st = body.story || {}; const ap = body.approach || {}; const fe = body.featured || {}; const cta = body.cta || {};
  const imgs = h.images || [];
  return (
    <Page dh={3440} mh={4398}>
      <Rect d={[0, 0, 780, 760]} m={[0, 0, 390, 360]} bg="#e4d7c3" />
      {imgs.slice(0, 3).map((src, i) => <Img key={src + i} src={src} fit="contain" d={H_BOTTLES.d[i]} m={H_BOTTLES.m[i]} />)}
      <Rect d={[780, 0, 660, 760]} m={[0, 360, 390, 340]} bg="#1f3d2f" />
      <Text v={h.eyebrow} d={[852, 278]} m={[20, 400]} className={cx(hs.eyebrow, hs.cSand)} />
      <Text as="h1" v={h.title} d={[852, 312]} m={[20, 434]} f={[42, 47]} mf={[30, 34]} className={hs.cWhite} />
      <Text v={h.text} d={[852, 482.5]} m={[20, 490.5]} f={[16, 25]} mf={[14, 23]} mw={220} className={hs.cSand} />

      <Text v={ph.eyebrow} d={[72, 818]} m={[20, 758]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text v={ph.text} d={[380, 806]} m={[20, 794]} f={[38, 48.7]} mf={[24, 30.8]} mw={235} className={hs.cInk} />

      <Img src={labPhoto} d={[0, 1240, 780, 620]} m={[0, 1080, 390, 360]} />
      <Rect d={[780, 1240, 660, 620]} m={[0, 1440, 390, 340]} bg="#f7f5f0" />
      <Text v={st.eyebrow} d={[852, 1448]} m={[20, 1480]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h2" v={st.title} d={[852, 1478.5]} m={[20, 1512]} f={[42, 54]} mf={[30, 38]} className={hs.cInk} />
      <Text v={st.text} d={[852, 1618.5]} m={[20, 1610]} f={[16, 25]} mf={[14, 22]} mw={215} className={hs.cMuted} />

      <Img src={shelfPhoto} d={[660, 1860, 780, 620]} m={[0, 1780, 390, 360]} />
      <Rect d={[0, 1860, 660, 620]} m={[0, 2140, 390, 340]} bg="#1a3d2e" />
      <Text v={ap.eyebrow} d={[72, 2068]} m={[20, 2180]} className={cx(hs.eyebrow, hs.cSand)} />
      <Text as="h2" v={ap.title} d={[72, 2102]} m={[20, 2214]} f={[42, 47]} mf={[30, 34]} className={hs.cWhite} />
      <Text v={ap.text} d={[72, 2184.5]} m={[20, 2270.5]} f={[16, 25]} mf={[14, 23]} mw={175} className={hs.cSand} />
      <LinkTo link={ap.link} d={[72, 2259]} m={[20, 2337]} className={cx(hs.link, hs.cSand)} />

      <Text v={fe.eyebrow} d={[72, 2538]} m={[20, 2538]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h2" v={fe.title} d={[72, 2566]} m={[20, 2564]} f={[40, 45]} mf={[26, 29]} className={hs.cInk} />
      {(cols || []).slice(0, 3).map((c, i) => {
        const to = href(`/shop?collection=${encodeURIComponent(c.slug)}`);
        const box = at({ d: TILES.box.d[i], m: TILES.box.m[i] });
        return (
          <div key={c.slug}>
            <Link to={to} className={box.className} style={{ ...box.style, background: TILES.colors[i] }} aria-label={c.name} />
            <Img src={c.imageUrl} fit="contain" d={TILES.bottle.d[i]} m={TILES.bottle.m[i]} />
            <Link to={to} {...at({ d: TILES.name.d[i], m: TILES.name.m[i], f: [20, 22], className: cx(hs.cInk, hs.colName) })}>{c.name}</Link>
          </div>
        );
      })}

      <Rect d={[0, 3140, 1440, 300]} m={[0, 4098, 390, 300]} bg="#1f3d2f" />
      <Text as="h2" v={cta.eyebrow} d={['c', 3206]} m={['c', 4180]} f={[44, 49]} mf={[28, 31]} className={hs.cWhite} />
      <LinkTo link={cta.button} d={[600, 3310, 240, 52]} m={[75, 4268, 240, 46]} className={cx(hs.btn, hs.btnWhite)} />
    </Page>
  );
}

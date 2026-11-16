/** 11 Architect of Perfumery — Figma 7:25978 (1440×3948) / 7:32285 (390×4214), header and footer excluded. */
import { Page, Rect, Img, Text, hs, cx, at } from './kit';
import ProductCard from '../../../components/product/ProductCard';
import { useApi } from '../../../hooks/useApi';
import { catalogApi } from '../../../services/endpoints';
import { useI18n } from '../../../i18n';
import logoGreen from '../../../assets/figma/logo/logo-green.png';
import shelfPhoto from '../../../assets/figma/photos/lab-shelf.jpg';

const FEAT_X = [72, 396, 720, 1044];

export default function Architect({ body }) {
  const { locale } = useI18n();
  const { data: list } = useApi(`products:preview:${locale}`, () => catalogApi.products({ page_size: 4, sort: 'name' }));
  const h = body.hero || {}; const fs = body.features || []; const pr = body.product || {}; const vi = body.visual || {}; const pv = body.preview || {};
  return (
    <Page dh={3400} mh={3470}>
      <Img src={logoGreen} fit="contain" d={[656, 70, 127, 190]} m={[152, 60, 87, 130]} />
      <Text v={h.eyebrow} d={['c', 298]} m={['c', 218]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h1" v={h.title} d={['c', 321]} m={['c', 250.5]} f={[64, 82]} mf={[32, 41]} className={hs.cInk} />
      <Text v={h.text} d={['c', 546]} m={['c', 360]} f={[18, 20]} mf={[14, 22]} mw={230} className={hs.cMuted} />

      <Rect d={[0, 820, 1440, 340]} m={[0, 640, 390, 690]} bg="#f7f5f0" />
      {fs.slice(0, 4).map((it, i) => (
        <div key={it.n || i}>
          <Text v={it.n} d={[FEAT_X[i], 896]} m={[20, 666 + i * 150]} f={[34, 38]} className={hs.cAccent} />
          <Text as="h3" v={it.title} d={[FEAT_X[i], 962]} m={[20, 733 + i * 150]} f={[18, 20]} mf={[17, 19]} className={hs.cInk} />
          <Text v={it.text} d={[FEAT_X[i], 996]} m={[20, 766 + i * 150]} f={[14, 16]} className={hs.cMuted} />
        </div>
      ))}

      <Rect d={[0, 1160, 1440, 620]} m={[0, 1330, 390, 700]} bg="#f7f5f0" />
      <Img src={pr.image} fit="contain" d={[948, 1294, 203, 446]} m={[136, 1391, 118, 259]} />
      <Text v={pr.eyebrow} d={[72, 1368]} m={[20, 1730]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h2" v={pr.title} d={[72, 1398.5]} m={[20, 1762]} f={[42, 54]} mf={[30, 38]} className={hs.cInk} />
      <Text v={pr.text} d={[72, 1542]} m={[20, 1863]} f={[16, 18]} mf={[14, 16]} className={hs.cMuted} />

      <Text v={vi.eyebrow} d={[72, 1838]} m={[20, 2088]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Img src={shelfPhoto} d={[72, 1890, 760, 540]} m={[20, 2130, 350, 260]} />
      <Rect d={[760, 2160, 420, 460]} m={[20, 2410, 170, 290]} bg="#1f3d2f" />
      <Img src={vi.image} fit="contain" d={[867, 2332, 206, 248]} m={[40, 2503, 131, 157]} />
      <Text as="h2" v={vi.title} d={[72, 2466]} f={[44, 49]} className={hs.cInk} />
      <Text v={vi.text} d={[1200, 1961.5]} m={[210, 2433]} f={[15, 24]} mf={[14, 22.3]} className={hs.cMuted} />

      <Rect d={[0, 2680, 1440, 720]} m={[0, 2790, 390, 680]} bg="#f7f5f0" />
      <Text v={pv.eyebrow} d={[72, 2738]} m={[20, 2848]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h2" v={pv.title} d={[72, 2766]} m={[20, 2872]} f={[40, 45]} mf={[26, 33]} mw={140} className={hs.cInk} />
      <div {...at({ d: [72, 2867], m: [20, 2977], className: hs.grid4 })}>
        {(list ? list.items : []).slice(0, 4).map((p, i) => <div key={p.id} className={i > 1 ? hs.hideM : undefined}><ProductCard product={p} index={i} cols={4} variant="list" /></div>)}
      </div>
    </Page>
  );
}

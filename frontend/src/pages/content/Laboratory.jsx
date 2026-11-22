/**
 * 14 Perfume Laboratory — Figma 7:26577 (1440×3108) / 7:32900 (390×3654).
 * The booking area (CMS "booking" eyebrow + title) renders the shared BookingSection — the same component, API,
 * database and Admin Panel flow as /booking — in normal page flow below the fixed Figma canvas, because the booking
 * experience is taller than the canvas band and must stay responsive like on /booking.
 */
import { Page, Rect, Img, Text, hs, cx } from './canvas/kit';
import Seo from '../../components/layout/Seo';
import { LoadingState, ErrorState } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { publicApi } from '../../services/endpoints';
import { useContentTree } from '../../cms/SiteContent';
import { useI18n } from '../../i18n';
import BookingSection from '../booking/BookingSection';
import bs from '../booking/booking.module.css';
import labPhoto from '../../assets/figma/photos/lab.jpg';
import shelfPhoto from '../../assets/figma/photos/lab-shelf.jpg';

const STEP_X = [72, 396, 720, 1044];

export default function Laboratory() {
  const { locale, t } = useI18n();
  const { data: raw, error, refetch } = useApi(`page:laboratory:${locale}`, () => publicApi.page('laboratory'));
  const page = useContentTree(raw, 'page.laboratory');
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!page) return <LoadingState />;
  const b = page.body || {}; const h = b.hero || {}; const pr = b.process || {}; const bk = b.booking || {};
  return (
    <>
      <Seo title={page.seoTitle || page.title} description={page.seoDescription} />
      <div className="cms-contents" data-cms-section="page.laboratory">
      <Page dh={1840} mh={1920}>
        <Img src={labPhoto} d={[0, 0, 780, 760]} m={[0, 0, 390, 360]} />
        <Rect d={[780, 0, 660, 760]} m={[0, 360, 390, 340]} bg="#1f3d2f" />
        <Text v={h.eyebrow} d={[852, 278]} m={[20, 400]} className={cx(hs.eyebrow, hs.cSand)} />
        <Text as="h1" v={h.title} d={[852, 312]} m={[20, 434]} f={[42, 47]} mf={[30, 34]} className={hs.cWhite} />
        <Text v={h.text} d={[852, 394.5]} m={[20, 490.8]} f={[16, 25]} mf={[14, 22.5]} mw={255} className={hs.cSand} />

        <Text v={pr.eyebrow} d={[72, 818]} m={[20, 758]} className={cx(hs.eyebrow, hs.cAccent)} />
        <Text as="h2" v={pr.title} d={[72, 846]} m={[20, 781]} f={[40, 45]} mf={[26, 33]} mw={235} className={hs.cInk} />
        {(pr.steps || []).slice(0, 4).map((st, i) => (
          <div key={st.n || i}>
            <Rect d={[STEP_X[i], 987, 294, 1]} m={[20, 887 + i * 140, 350, 1]} bg="#b08d62" />
            <Text v={st.n} d={[STEP_X[i], 1007]} m={[20, 907 + i * 140]} f={[30, 34]} className={hs.cAccent} />
            <Text as="h3" v={st.title} d={[STEP_X[i], 1053]} m={[20, 953 + i * 140]} f={[18, 20]} className={hs.cInk} />
            <Text v={st.text} d={[STEP_X[i], 1083]} m={[20, 983 + i * 140]} f={[14, 16]} className={hs.cMuted} />
          </div>
        ))}

        <Img src={shelfPhoto} d={[0, 1220, 860, 620]} m={[0, 1400, 390, 300]} />
        <Rect d={[860, 1220, 580, 620]} m={[0, 1700, 390, 220]} bg="#1f3d2f" />
        <Img src={pr.image} fit="contain" d={[1011, 1465, 278, 335]} m={[146, 1761, 99, 119]} />

      </Page>
      </div>
      <section id="request" className={bs.band} aria-labelledby="lab-booking-title" data-cms-section="laboratory-booking">
        <div className={`container ${bs.bandHead}`}>
          {bk.eyebrow && <p className="eyebrow">{bk.eyebrow}</p>}
          <h2 id="lab-booking-title" className={bs.bandTitle}>{bk.title || t('booking.pageTitle')}</h2>
        </div>
      </section>
      <BookingSection />
    </>
  );
}

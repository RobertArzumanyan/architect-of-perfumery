/** 19 IAAPF (Figma 7:27191 / 7:33531) and 20 Arsenyan (7:27257 / 7:33588) — header and footer excluded. */
import { Page, Rect, Text, hs, cx } from './kit';

const COLS = [72, 504, 936];
const GALLERY = { d: [[72, 1180, 424, 560], [508, 1180, 424, 560], [944, 1180, 424, 560]], m: [[20, 1190, 169, 320], [201, 1190, 169, 320], null] };

export function Iaapf({ body }) {
  const h = body.hero || {}; const sec = body.sections || []; const intro = sec[0] || {}; const gal = body.gallery || [];
  return (
    <Page dh={1820} mh={1590}>
      <Rect d={[0, 0, 1440, 700]} m={[0, 0, 390, 560]} bg="#f7f5f0" />
      <Text v={h.photo_label} d={['c', 339]} m={['c', 269]} className={hs.phLabel} />
      <Rect d={[72, 400, 620, 240]} m={[20, 320, 350, 200]} bg="#fff" />
      <Text v={h.title} d={[100, 443]} m={[48, 348]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h1" v={intro.title} d={[100, 476]} m={[48, 380]} f={[44, 49]} mf={[30, 34]} className={hs.cInk} />
      <Text v={intro.text} d={[100, 576]} m={[48, 446]} f={[14, 16]} mf={[14, 22]} mw={205} className={hs.cMuted} />
      {sec.slice(1, 4).map((it, i) => (
        <div key={it.title}>
          <Rect d={[COLS[i], 830, 392, 1]} m={[20, 630 + i * 170, 350, 1]} bg="#b08d62" />
          <Text as="h2" v={it.title} d={[COLS[i], 852]} m={[20, 658 + i * 170]} f={[28, 31]} mf={[22, 25]} className={hs.cInk} />
          <Text v={it.text} d={[COLS[i], 945]} m={[20, 716 + i * 170]} f={[15, 17]} mf={[14, 22]} mw={225} className={hs.cMuted} />
        </div>
      ))}
      {gal.slice(0, 3).map((label, i) => (
        <div key={label}>
          <Rect d={GALLERY.d[i]} m={GALLERY.m[i] || undefined} bg="#f7f5f0" />
          <Text v={label} d={[GALLERY.d[i][0], 1449, 424]} m={GALLERY.m[i] ? [GALLERY.m[i][0] + 20, 1339, 129] : undefined} className={hs.phLabel} />
        </div>
      ))}
    </Page>
  );
}

const INFO_X = [372, 712, 1052];

export function Arsenyan({ body }) {
  const h = body.hero || {}; const st = body.story || {}; const id = body.ideology || {}; const info = body.info || {};
  return (
    <Page dh={2160} mh={2140}>
      <Rect d={[0, 0, 1440, 620]} m={[0, 0, 390, 420]} bg="#e4d7c3" />
      <Text as="h1" v={h.title} d={['c', 200]} m={['c', 162]} f={[150, 169]} mf={[58, 65]} className={hs.cGreenDark} />
      <Text v={h.text} d={['c', 402]} m={['c', 256]} f={[18, 20]} mf={[14, 16]} className={hs.cGreenDark} />
      <Rect d={[0, 620, 780, 620]} m={[0, 420, 390, 360]} bg="#f7f5f0" />
      <Text v={h.photo_label} d={[0, 919, 780]} m={[0, 589, 390]} className={hs.phLabel} />
      <Text v={st.eyebrow} d={[852, 828]} m={[20, 820]} className={cx(hs.eyebrow, hs.cAccent)} />
      <Text as="h2" v={st.title} d={[852, 862]} m={[20, 854]} f={[42, 47]} mf={[30, 34]} className={hs.cInk} />
      <Text v={st.text} d={[852, 948]} m={[20, 914]} f={[16, 18]} mf={[14, 16]} mw={240} className={hs.cMuted} />
      <Rect d={[660, 1240, 780, 620]} m={[0, 1120, 390, 360]} bg="#f7f5f0" />
      <Text v={st.photo_label} d={[660, 1539, 780]} m={[0, 1289, 390]} className={hs.phLabel} />
      <Rect d={[0, 1240, 660, 620]} m={[0, 1480, 390, 340]} bg="#1f3d2f" />
      <Text v={id.eyebrow} d={[72, 1448]} m={[20, 1520]} className={cx(hs.eyebrow, hs.cSand)} />
      <Text as="h2" v={id.title} d={[72, 1482]} m={[20, 1555]} f={[42, 47]} mf={[29, 33]} className={hs.cWhite} />
      <Text v={id.text} d={[72, 1568]} m={[20, 1610]} f={[16, 18]} mf={[14, 23]} mw={245} className={hs.cSand} />
      <Rect d={[0, 1860, 1440, 300]} m={[0, 1820, 390, 320]} bg="#f7f5f0" />
      <Text v={info.eyebrow} d={[72, 1918]} m={[20, 1878]} className={cx(hs.eyebrow, hs.cAccent)} />
      {(info.items || []).slice(0, 3).map((it, i) => (
        <div key={it.title}>
          <Text as="h3" v={it.title} d={[INFO_X[i], 1912]} m={[20, 1922 + i * 64]} f={[18, 20]} className={hs.cInk} />
          <Text v={it.text} d={[INFO_X[i], 1942]} m={[20, 1952 + i * 64]} f={[14, 16]} className={hs.cMuted} />
        </div>
      ))}
    </Page>
  );
}

/** 02 Hero — Regular: cream with three bottles on a shelf; Christmas: night bokeh, tree, gifts, two CTAs. */
import { Section, Plate, Bottle, Txt, CmsLink, s, cx, at } from './shared';
import { canvas } from './layout';
import { PLATES } from './plates';

const ART = {
  regular: { d: [[853, 180, 214, 520], [1012, 270, 196, 430], [1116, 400, 249, 300]], m: [[63, 400, 124, 300], [148, 450, 114, 250], [214, 530, 141, 170]] },
  christmas: { d: [[878, 345, 194, 470], [1022, 425, 177, 390], [1113, 545, 224, 270]], m: [[63, 400, 124, 300], [148, 450, 114, 250], [214, 530, 141, 170]] },
};

export default function Hero({ section, christmas }) {
  const c = section.content;
  const imgs = (section.config && section.config.images) || [];
  const art = ART[christmas ? 'christmas' : 'regular'];
  if (christmas) {
    return (
      <Section bg="#0b2f26" label={c.eyebrow}>
        <div {...canvas(860, 740)}>
          <Plate desktop={PLATES.hero[0]} mobile={PLATES.hero[1]} top={-2} />
          {imgs.map((src, i) => <Bottle key={src + i} src={src} d={art.d[i]} m={art.m[i]} />)}
          <Txt c={c} k="eyebrow" d={[72, 208]} m={[20, 118]} className={cx(s.eyebrow, s.cChampagne)} />
          <Txt c={c} k="title" as="h1" d={[72, 226]} m={[20, 140]} f={[64, 84]} mf={[38, 50]} className={s.cWhite} />
          <Txt c={c} k="text" d={[72, 424]} m={[20, 0]} f={[16, 18]} className={s.cCream} />
          <CmsLink link={c.cta} pos={{ d: [72, 476, 220, 52], m: [20, 262, 190, 46] }} className={cx(s.btn, s.btnGold)} />
          <CmsLink link={c.cta2} pos={{ d: [308, 476, 200, 52] }} className={cx(s.btn, s.btnGoldOutline)} />
        </div>
      </Section>
    );
  }
  return (
    <Section bg="#f7f5f0" label={c.eyebrow}>
      <div {...canvas(780, 740)}>
        <span {...at({ d: [860, 560, 500, 1], m: [50, 690, 290, 1], className: s.shelf })} aria-hidden="true" />
        {imgs.map((src, i) => <Bottle key={src + i} src={src} d={art.d[i]} m={art.m[i]} />)}
        <Txt c={c} k="eyebrow" d={[72, 218]} m={[20, 58]} className={cx(s.eyebrow, s.cAccent, s.mcGold)} />
        <Txt c={c} k="title" as="h1" d={[72, 238.5]} m={[20, 92]} f={[56, 74]} mf={[27, 40]} className={s.cInk} />
        <Txt c={c} k="text" d={[72, 414]} m={[20, 192]} f={[16, 18]} mf={[14, 16]} className={s.cMuted} />
        <CmsLink link={c.cta} pos={{ d: [72, 470, 200, 52], m: [20, 228, 180, 46] }} className={cx(s.btn, s.btnGreen)} />
      </div>
    </Section>
  );
}

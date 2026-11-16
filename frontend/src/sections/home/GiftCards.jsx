/** 09 Gift Cards — Regular: one green card preview on a sand band; Christmas: three stacked designs on wine bokeh. */
import { Section, Plate, Txt, CmsLink, s, cx, at, mob } from './shared';
import { canvas } from './layout';
import Box from './Box';
import { PLATES } from './plates';
import logoWhite from '../../assets/figma/logo/logo-white.png';

// Christmas card stack (Figma 09): text offsets inside each card; card 1 white text, cards 2–3 emerald.
const STACK = {
  d: [[92, 110], [192, 200], [292, 290]],
  m: [[20, 60], [50, 120], [80, 180]],
  colors: [s.cWhite, s.cEmerald, s.cEmerald],
};

export default function GiftCards({ section, christmas }) {
  const c = section.content;
  if (christmas) {
    const cards = c.cards || [];
    return (
      <Section bg="#4a0d18" label={c.title}>
        <div {...canvas(680, 660)}>
          <Plate desktop={PLATES.gift_cards[0]} mobile={PLATES.gift_cards[1]} />
          {cards.slice(0, 3).map((card, i) => {
            const [dx, dy] = STACK.d[i]; const [mx, my] = STACK.m[i];
            return (
              <div key={card.design} aria-hidden="true">
                <span {...at({ d: [dx + 150, dy + 64], m: [mx + 100, my + 46], className: cx(s.gcBrand, STACK.colors[i]) })}>{c.card_brand}</span>
                <span {...at({ d: [dx + 150, dy + 99], className: cx(s.gcName, STACK.colors[i]) })}>{card.label}</span>
                <span {...at({ m: [mx + 100, my + 74], className: cx(s.gcName, STACK.colors[i]) })}>{mob(c, 'card_label') || card.label}</span>
                <span {...at({ d: [dx + 270, dy + 212, 120], className: cx(s.gcAmount, STACK.colors[i]) })}>{c.card_amount}</span>
              </div>
            );
          })}
          <Txt c={c} k="eyebrow" d={[800, 218]} m={[20, 398]} className={cx(s.eyebrow, s.cChampagne)} />
          <Txt c={c} k="title" as="h2" d={[800, 246]} m={[20, 424]} f={[52, 58]} mf={[34, 38]} className={s.cWhite} />
          <Txt c={c} k="text" d={[800, 336]} m={[20, 481]} f={[16, 26]} mf={[14, 22]} className={s.cCream} />
          <CmsLink link={c.cta} pos={{ d: [800, 430, 220, 52], m: [20, 560, 200, 46] }} className={cx(s.btn, s.btnGold)} />
        </div>
      </Section>
    );
  }
  // Regular: the custom-scent section ends 61 px above this group and the brand story overlaps its last 61 px (Figma).
  return (
    <Section bg="#fff" label={c.title}>
      <div {...canvas(620, 660)}>
        <Box d={[109, 61, 1331, 559]} m={[0, 0, 390, 660]} bg="#e4d7c3" />
        <Box d={[221, 191, 500, 320]} m={[35, 70, 320, 210]} bg="#1f3d2f" aria-hidden="true" />
        <img src={logoWhite} alt="" aria-hidden="true" {...at({ d: [421, 256, 100, 150], m: [158, 100, 73, 110], className: s.contain })} />
        <Txt c={c} k="card_label" d={[221, 443, 500]} m={[35, 239, 320]} className={s.cardLabel} />
        <Txt c={c} k="eyebrow" d={[869, 259]} m={[20, 398]} className={cx(s.eyebrow, s.cGreen)} />
        <Txt c={c} k="title" as="h2" d={[869, 291]} m={[20, 424]} f={[48, 54]} mf={[34, 38]} className={s.cInk} />
        <Txt c={c} k="text" d={[869, 377]} m={[20, 481]} f={[16, 26]} mf={[14, 22]} className={s.cInk} />
        <CmsLink link={c.cta} pos={{ d: [869, 471, 220, 52], m: [20, 560, 200, 46] }} className={cx(s.btn, s.btnGreen)} />
      </div>
    </Section>
  );
}

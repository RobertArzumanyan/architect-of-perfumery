/** Christmas-only sections: 06b Holiday Offers and 06c Gift Wrapping. */
import { Section, Plate, Bottle, Txt, s, cx, at } from './shared';
import { canvas } from './layout';
import { PLATES } from './plates';

const OFFER = {
  title: { d: [[72, 540], [512, 540], [952, 540]], m: [[20, 418], [20, 778], [20, 1138]] },
  terms: { d: [[72, 580], [512, 580], [952, 580]], m: [[20, 453], [20, 813], [20, 1173]] },
  bottle: { d: [[308, 260, 109, 240], null, [1100, 220, 119, 290]], m: [[224, 187, 91, 200], null, [148, 887, 93, 225]] },
};

export function HolidayOffers({ section }) {
  const c = section.content;
  const items = c.items || [];
  const images = (section.config && section.config.item_images) || [];
  return (
    <Section bg="#0b2f26" label={c.title}>
      <div {...canvas(700, 1252)}>
        <Plate desktop={PLATES.holiday_offers[0]} mobile={PLATES.holiday_offers[1]} />
        <Txt c={c} k="eyebrow" d={['c', 84]} m={['c', 50]} className={cx(s.eyebrow, s.cChampagne)} />
        <Txt c={c} k="title" as="h2" d={['c', 112]} m={['c', 82]} f={[44, 49]} mf={[26, 29]} className={s.cWhite} />
        {items.slice(0, 3).map((it, i) => (
          <div key={it.title}>
            {OFFER.bottle.d[i] && <Bottle src={images[i]} d={OFFER.bottle.d[i]} m={OFFER.bottle.m[i]} />}
            <h3 {...at({ d: OFFER.title.d[i], m: OFFER.title.m[i], f: [22, 25], mf: [20, 22], className: s.cWhite })}>{it.title}</h3>
            <p {...at({ d: OFFER.terms.d[i], m: OFFER.terms.m[i], f: [14, 16], mf: [13, 15], className: s.cCream })}>{it.terms}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

const WRAP = {
  d: [[72, 190, 306, 324], [402, 190, 306, 324], [732, 190, 306, 324], [1062, 190, 306, 324]],
  m: [[20, 136, 167, 190], [203, 136, 167, 190], [20, 396, 167, 190], [203, 396, 167, 190]],
  name: { d: [[72, 536], [402, 536], [732, 536], [1062, 536]], m: [[20, 341], [203, 341], [20, 601], [203, 601]] },
  desc: { d: [[72, 568], [402, 568], [732, 568], [1062, 568]] },
};

export function GiftWrapping({ section }) {
  const c = section.content;
  const wraps = (section.data && section.data.wraps) || [];
  return (
    <Section bg="#fbf6ea" label={c.title}>
      {/* the laboratory garland overlaps this section's last 23 / 25 px (Figma) */}
      <div {...canvas(617, 655)}>
        <Txt c={c} k="eyebrow" d={[72, 78]} m={[20, 48]} className={cx(s.eyebrow, s.cWine)} />
        <Txt c={c} k="title" as="h2" d={[72, 106]} m={[20, 80]} f={[44, 49]} mf={[26, 29]} className={s.cInk} />
        {wraps.slice(0, 4).map((w, i) => (
          <div key={w.key}>
            {w.imageUrl && <img src={w.imageUrl} alt="" aria-hidden="true" {...at({ d: WRAP.d[i], m: WRAP.m[i], className: s.cover })} />}
            <h3 {...at({ d: WRAP.name.d[i], m: WRAP.name.m[i], f: [18, 20], mf: [15, 17], className: s.cInk })}>{w.name}</h3>
            {w.description && <p {...at({ d: WRAP.desc.d[i], f: [14, 16], className: s.cMuted })}>{w.description}</p>}
          </div>
        ))}
      </div>
    </Section>
  );
}

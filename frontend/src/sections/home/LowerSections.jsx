/** 07 Perfume Laboratory, 08 Custom Scent, 10 Brand Story, 11 IAAPF & Arsenyan. */
import { Link } from 'react-router-dom';
import { Section, Plate, Bottle, Txt, CmsLink, s, cx, at, mob } from './shared';
import { canvas } from './layout';
import Box from './Box';
import { PLATES } from './plates';
import labPhoto from '../../assets/figma/photos/lab.jpg';
import shelfPhoto from '../../assets/figma/photos/lab-shelf.jpg';
import { useI18n } from '../../i18n';

function Steps({ c, y, my, rule }) {
  const d = c.steps || [];
  const m = mob(c, 'steps') || d;
  // Figma: step text, then a 1 px rule 32 px (desktop) / 31 px (mobile) below the text top; steps every 44 px.
  return (
    <ol>
      {d.map((step, i) => (
        <li key={`d${step}`} {...at({ d: [72, y + i * 44, 468], f: [16, 18], className: s.cWhite })}>
          {step}<hr className={s.rule} style={{ '--rule': rule, marginTop: 14 }} />
        </li>
      ))}
      {m.map((step, i) => (
        <li key={`m${step}`} {...at({ m: [20, my + i * 44, 350], mf: [15, 17], className: s.cWhite })}>
          {step}<hr className={s.rule} style={{ '--rule': rule, marginTop: 14 }} />
        </li>
      ))}
    </ol>
  );
}

export function Laboratory({ section, christmas }) {
  const c = section.content;
  if (christmas) {
    return (
      <Section bg="#4a0d18" label={c.title}>
        <div {...canvas(843, 845)}>
          <Plate desktop={PLATES.laboratory[0]} mobile={PLATES.laboratory[1]} />
          <Txt c={c} k="eyebrow" d={[72, 241]} m={[20, 473]} className={cx(s.eyebrow, s.cChampagne)} />
          <Txt c={c} k="title" as="h2" d={[72, 269]} m={[20, 503]} f={[52, 58]} mf={[34, 38]} className={s.cWhite} />
          <Txt c={c} k="text" d={[72, 363]} m={[20, 560]} f={[16, 26]} mf={[14, 22]} className={s.cCream} />
          <Steps c={c} y={477} my={650} rule="#8a4a55" />
        </div>
      </Section>
    );
  }
  return (
    <Section bg="#1f3d2f" label={c.title}>
      <div {...canvas(820, 820)}>
        <img src={labPhoto} alt="" {...at({ d: [620, 0, 820, 820], m: [0, 0, 390, 400], className: s.cover })} />
        <Txt c={c} k="eyebrow" d={[72, 218]} m={[20, 448]} className={cx(s.eyebrow, s.cSand)} />
        <Txt c={c} k="title" as="h2" d={[72, 246]} m={[20, 478]} f={[52, 58]} mf={[34, 38]} className={s.cWhite} />
        <Txt c={c} k="text" d={[72, 340]} m={[20, 535]} f={[16, 26]} mf={[14, 22]} className={s.cSand} />
        <Steps c={c} y={454} my={625} rule="#4c6658" />
      </div>
    </Section>
  );
}

export function CustomScent({ section, christmas }) {
  const c = section.content;
  return (
    <Section bg={christmas ? '#0b2f26' : '#fff'} label={c.title}>
      <div {...canvas(christmas ? 680 : 560, christmas ? 620 : 400)}>
        {christmas && <Plate desktop={PLATES.custom_scent[0]} mobile={PLATES.custom_scent[1]} />}
        <Txt c={c} k="eyebrow" d={['c', christmas ? 178 : 128]} m={['c', christmas ? 144 : 78]} className={cx(s.eyebrow, christmas ? s.cChampagne : s.cAccent, !christmas && s.mcGold)} />
        <Txt c={c} k="title" as="h2" d={['c', christmas ? 202 : 162]} m={['c', christmas ? 172 : 108]} f={[52, 58]} mf={[32, 44]} className={christmas ? s.cWhite : s.cInk} />
        <Txt c={c} k="text" d={['c', christmas ? 286 : 254]} f={[16, 18]} className={christmas ? s.cCream : s.cMuted} />
        <CmsLink link={c.cta} pos={{ d: [600, christmas ? 332 : 320, 240, 52], m: [85, christmas ? 290 : 250, 220, 46] }} className={cx(s.btn, christmas ? s.btnGold : s.btnGreen)} />
      </div>
    </Section>
  );
}

export function BrandStory({ section, christmas }) {
  const c = section.content;
  const bottle = section.config && section.config.image;
  return (
    <Section bg={christmas ? '#fbf6ea' : '#fff'} label={c.eyebrow}>
      <div {...canvas(900, 820)}>
        {christmas && <Plate desktop={PLATES.brand_story[0]} />}
        <img src={shelfPhoto} alt="" {...at({ d: christmas ? undefined : [760, 100, 608, 500], m: [80, 280, 290, 300], className: s.cover })} />
        <Box d={christmas ? undefined : [560, 420, 320, 400]} m={[20, 500, 190, 280]} bg={christmas ? '#0f4c3a' : '#f7f5f0'} />
        <Bottle src={bottle} d={[652, 480, 136, 300]} m={[65, 540, 100, 220]} />
        <Txt c={c} k="eyebrow" d={[72, 108]} m={[20, 48]} className={cx(s.eyebrow, christmas ? s.cWine : s.cAccent)} />
        <Txt c={c} k="title" as="h2" d={[72, 133]} m={[20, 76]} f={[52, 68]} mf={[32, 44]} className={s.cInk} />
        <Txt c={c} k="text" d={[72, 330]} m={[20, 189]} f={[16, 26]} mf={[14, 22]} className={s.cMuted} />
      </div>
    </Section>
  );
}

const PARTNER = {
  box: { d: [[0, 0, 720, 620], [720, 0, 720, 620]], m: [[0, 0, 390, 360], [0, 360, 390, 360]] },
  label: { d: [[0, 298, 720], [720, 298, 720]], m: [[0, 168, 390], [0, 528, 390]] },
  panel: { d: [[48, 460, 360, 112], [768, 460, 360, 112]], m: [[20, 260, 240, 80], [20, 620, 240, 80]] },
  title: { d: [[80, 484], [800, 484]], m: [[40, 270], [40, 630]] },
  link: { d: [[80, 534], [800, 534]], m: [[40, 308], [40, 668]] },
  colors: ['#f7f5f0', '#e4d7c3'],
};

export function Partners({ section, christmas }) {
  const { href } = useI18n();
  const c = section.content;
  const items = (c.items || []).slice(0, 2);
  return (
    <Section bg="#fff" label={items.map((p) => p.title).join(' · ')}>
      <div {...canvas(620, 720)}>
        {!christmas && items.map((p, i) => <Box key={`bg${p.title}`} d={PARTNER.box.d[i]} m={PARTNER.box.m[i]} bg={PARTNER.colors[i]} />)}
        {christmas && <Plate desktop={PLATES.partners[0]} mobile={PLATES.partners[1]} />}
        {items.map((p, i) => (
          <div key={p.title}>
            {p.photo_label && (
              <span {...at({ d: PARTNER.label.d[i], m: PARTNER.label.m[i], className: cx(s.placeholderLabel, christmas ? s.cCream : i ? s.cGreen : s.cMuted) })}>{p.photo_label}</span>
            )}
            <Box d={PARTNER.panel.d[i]} m={PARTNER.panel.m[i]} bg={christmas ? '#fbf6ea' : '#fff'} />
            <h3 {...at({ d: PARTNER.title.d[i], m: PARTNER.title.m[i], f: [30, 34], mf: [22, 25], className: s.cInk })}>{p.title}</h3>
            {p.link && <Link to={href(p.link.href)} {...at({ d: PARTNER.link.d[i], m: PARTNER.link.m[i], className: cx(s.link, christmas ? s.cWine : s.cGreen, !christmas && s.mcAccent) })}>{p.link.label}</Link>}
          </div>
        ))}
      </div>
    </Section>
  );
}

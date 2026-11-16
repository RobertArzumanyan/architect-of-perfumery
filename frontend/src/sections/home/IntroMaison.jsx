/** 03 Intro and 04 Maison de Parfum. */
import { Section, Plate, Txt, CmsLink, s, cx, at } from './shared';
import { canvas } from './layout';
import Box from './Box';
import { PLATES } from './plates';
import labPhoto from '../../assets/figma/photos/lab.jpg';

export function Intro({ section, christmas }) {
  const c = section.content;
  if (christmas) {
    return (
      <Section bg="#fbf6ea" label={c.eyebrow}>
        <div {...canvas(444, 358)}>
          <Plate desktop={PLATES.intro[0]} mobile={PLATES.intro[1]} />
          <Txt c={c} k="eyebrow" d={[420, 108]} m={[20, 158]} className={cx(s.eyebrow, s.cWine)} />
          <Txt c={c} k="text" d={[420, 135]} m={[20, 185.5]} f={[34, 52]} mf={[22, 34]} className={s.cInk} />
          <CmsLink link={c.link} pos={{ d: [420, 332], m: [20, 322] }} className={cx(s.link, s.cWine)} />
        </div>
      </Section>
    );
  }
  return (
    <Section bg="#fff" label={c.eyebrow}>
      <div {...canvas(400, 300)}>
        <Txt c={c} k="eyebrow" d={[72, 98]} m={[20, 48]} className={cx(s.eyebrow, s.cAccent)} />
        <Txt c={c} k="text" d={[380, 87]} m={[20, 75.5]} f={[34, 52]} mf={[22, 34]} className={s.cInk} />
        <CmsLink link={c.link} pos={{ d: [380, 286], m: [20, 212] }} className={cx(s.link, s.cGreen, s.mcAccent)} />
      </div>
    </Section>
  );
}

export function Maison({ section, christmas }) {
  const c = section.content;
  if (christmas) {
    return (
      <Section bg="#fff" label={c.eyebrow}>
        <div {...canvas(776, 762)}>
          <Plate desktop={PLATES.maison[0]} mobile={PLATES.maison[1]} />
          <Txt c={c} k="eyebrow" d={[760, 254]} m={[20, 510]} className={cx(s.eyebrow, s.cChampagne)} />
          <Txt c={c} k="title" as="h2" d={[760, 286]} m={[20, 544]} f={[48, 54]} mf={[32, 36]} className={s.cWhite} />
          <Txt c={c} k="text" d={[760, 378]} m={[20, 601]} f={[16, 26]} mf={[14, 22]} className={s.cCream} />
          <CmsLink link={c.link} pos={{ d: [760, 478], m: [20, 680] }} className={cx(s.link, s.cChampagne)} />
        </div>
      </Section>
    );
  }
  return (
    <Section bg="#fff" label={c.eyebrow}>
      <div {...canvas(760, 740)}>
        <img src={labPhoto} alt="" {...at({ d: [72, 0, 600, 760], m: [0, 0, 390, 440], className: s.cover })} />
        <Box d={[672, 0, 696, 760]} m={[0, 440, 390, 300]} bg="#f7f5f0" />
        <Txt c={c} k="eyebrow" d={[760, 238]} m={[20, 488]} className={cx(s.eyebrow, s.cAccent)} />
        <Txt c={c} k="title" as="h2" d={[760, 270]} m={[20, 522]} f={[48, 54]} mf={[32, 36]} className={s.cInk} />
        <Txt c={c} k="text" d={[760, 362]} m={[20, 579]} f={[16, 26]} mf={[14, 22]} className={s.cMuted} />
        <CmsLink link={c.link} pos={{ d: [760, 462], m: [20, 658] }} className={cx(s.link, s.cGreen)} />
      </div>
    </Section>
  );
}

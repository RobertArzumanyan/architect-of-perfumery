/** Renderers for the CMS page templates seeded from Figma (body = structured JSON per template). */
import { Link } from 'react-router-dom';
import s from './content.module.css';
import { Alert, Button } from '../../components/ui';
import { useI18n } from '../../i18n';
import { cx } from '../../utils/format';
import labPhoto from '../../assets/figma/photos/lab.jpg';
import shelfPhoto from '../../assets/figma/photos/lab-shelf.jpg';

const Eyebrow = ({ children }) => (children ? <p className="eyebrow">{children}</p> : null);
const Ph = ({ label }) => <div className={s.ph} aria-hidden="true">{label}</div>;
function CmsLink({ link, className }) {
  const { href } = useI18n();
  return link && link.href ? <Link to={href(link.href)} className={className || s.link}>{link.label}</Link> : null;
}

/** Split band: copy on one side, a photo (or labelled placeholder) on the other. */
export function Split({ block, photo, label, reverse, tone }) {
  if (!block) return null;
  const media = photo ? <img src={photo} alt="" /> : <Ph label={label || block.photo_label} />;
  return (
    <section className={cx(s.band, tone && s[tone])}>
      <div className={`container ${s.split}`}>
        {reverse && media}
        <div>
          <Eyebrow>{block.eyebrow}</Eyebrow>
          {block.title && <h2 className={s.h2}>{block.title}</h2>}
          {block.text && <p className={s.text}>{block.text}</p>}
          <CmsLink link={block.link} />
        </div>
        {!reverse && media}
      </div>
    </section>
  );
}

export function Steps({ block, items, tone }) {
  const list = items || (block && block.steps) || [];
  if (!list.length) return null;
  return (
    <section className={cx(s.band, tone && s[tone])}>
      <div className="container">
        {block && <><Eyebrow>{block.eyebrow}</Eyebrow>{block.title && <h2 className={s.h2}>{block.title}</h2>}</>}
        <ol className={s.steps}>{list.map((st, i) => <li key={st.n || i} className={s.step}>{st.n && <b>{st.n}</b>}<h3>{st.title}</h3>{st.text && <p>{st.text}</p>}</li>)}</ol>
      </div>
    </section>
  );
}

export function Statement({ block, tone }) {
  if (!block) return null;
  return <section className={cx(s.band, tone && s[tone])}><div className="container"><Eyebrow>{block.eyebrow}</Eyebrow><p className={s.big} style={{ marginTop: 24 }}>{block.text}</p></div></section>;
}

export function Gallery({ labels }) {
  if (!labels || !labels.length) return null;
  return <section className={s.band}><div className={`container ${s.gallery}`} style={{ marginTop: 0 }}>{labels.map((l) => <Ph key={l} label={l} />)}</div></section>;
}

/** 60–65 Policies — Figma 7:28684: TOC column at x 72, notice + sections at x 460 (720 wide); mobile: no TOC. */
export function Policy({ body }) {
  const sections = body.sections || [];
  return (
    <div className={`container ${s.policy}`}>
      <nav className={s.toc} aria-label={body.toc_title}>
        <p>{body.toc_title}</p>
        <ol>{sections.map((sec, i) => <li key={sec.title}><a href={`#sec-${i + 1}`} aria-current={i === 0 ? 'true' : undefined}>{sec.toc}</a></li>)}</ol>
      </nav>
      <div className={s.policyBody}>
        {body.notice && <p className={s.notice}>{body.notice}</p>}
        {sections.map((sec, i) => <section key={sec.title}><h2 id={`sec-${i + 1}`}>{sec.title}</h2><p>{sec.text}</p></section>)}
      </div>
    </div>
  );
}

/** Template → page body. Unknown templates fall back to the rich-text sections. */
export const TEMPLATES = {
  maison: (b) => (
    <>
      <Statement block={b.philosophy} tone="tint" />
      <Split block={b.story} photo={labPhoto} reverse />
      <Split block={b.approach} photo={shelfPhoto} tone="tint" />
      {b.cta && <section className={cx(s.band, s.cta)}><div className="container"><Eyebrow>{b.cta.eyebrow}</Eyebrow>{b.cta.button && <div style={{ marginTop: 24 }}><CtaButton link={b.cta.button} /></div>}</div></section>}
    </>
  ),
  architect: (b) => (
    <>
      <Steps items={b.features} tone="tint" />
      <Split block={b.product} photo={shelfPhoto} />
      {b.visual && <Split block={b.visual} photo={labPhoto} reverse tone="tint" />}
    </>
  ),
  laboratory_info: (b) => <><Steps block={b.process} tone="dark" /></>,
  iaapf: (b) => (
    <>
      {(b.sections || []).map((sec, i) => <Split key={sec.title} block={sec} label={b.hero && b.hero.photo_label} reverse={i % 2 === 1} tone={i % 2 ? 'tint' : undefined} />)}
      <Gallery labels={b.gallery} />
    </>
  ),
  arsenyan: (b) => (
    <>
      <Split block={b.story} reverse />
      <Statement block={b.ideology} tone="tint" />
      {b.info && <Steps block={{ eyebrow: b.info.eyebrow }} items={b.info.items} />}
    </>
  ),
};

function CtaButton({ link }) {
  const { href } = useI18n();
  return <Button to={href(link.href)}>{link.label}</Button>;
}

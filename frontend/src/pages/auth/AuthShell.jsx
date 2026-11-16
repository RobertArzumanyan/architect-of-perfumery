import s from './auth.module.css';
import Seo from '../../components/layout/Seo';
import labPhoto from '../../assets/figma/photos/lab.jpg';

export default function AuthShell({ title, lead, children, seo }) {
  return (
    <div className={s.split}>
      <Seo title={seo || title} />
      <img className={s.photo} src={labPhoto} alt="" />
      <div className={s.panel}>
        <div className={s.form}>
          <h1 className={s.title}>{title}</h1>
          {lead && <p className={s.lead}>{lead}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

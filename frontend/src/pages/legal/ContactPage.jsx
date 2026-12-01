/** Contact page: customer-service contacts, company details (bank requirement) and links to every published policy. */
import { Link } from 'react-router-dom';
import s from './legal.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { LoadingState, ErrorState } from '../../components/ui';
import { useI18n } from '../../i18n';
import { useTheme } from '../../store/ThemeContext';
import { usePolicies, PaymentLogos } from '../../components/legal/Legal';

export const SOCIAL_LABELS = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', telegram: 'Telegram', whatsapp: 'WhatsApp', viber: 'Viber', youtube: 'YouTube', linkedin: 'LinkedIn', x: 'X', pinterest: 'Pinterest', website: 'Website' };
export const telHref = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;

export default function ContactPage() {
  const { t, href } = useI18n();
  const { bootstrap, bootstrapError, refresh } = useTheme();
  const policies = usePolicies();
  if (!bootstrap && bootstrapError) return <ErrorState error={bootstrapError} onRetry={() => refresh().catch(() => {})} />;
  if (!bootstrap) return <LoadingState />;
  const b = bootstrap.business || {};
  const hasContacts = b.phone || b.email || b.address;
  const hasCompany = b.legalName || b.taxId || b.registrationNumber || b.legalAddress;
  return (
    <>
      <Seo title={t('contact.title')} />
      <PageTitle eyebrow={t('contact.eyebrow')} title={t('contact.title')} />
      <div className={`container ${s.contact}`} data-testid="contact-page">
        <section className={s.block} aria-labelledby="ct-contacts">
          <h2 id="ct-contacts">{t('contact.eyebrow')}</h2>
          {hasContacts ? (
            <dl>
              {b.phone && <div><dt>{t('contact.phone')}</dt><dd><a href={telHref(b.phone)} data-testid="contact-phone">{b.phone}</a></dd></div>}
              {b.email && <div><dt>{t('contact.email')}</dt><dd><a href={`mailto:${b.email}`} data-testid="contact-email">{b.email}</a></dd></div>}
              {b.address && <div><dt>{t('contact.address')}</dt><dd>{b.address}</dd></div>}
              {b.hours && <div><dt>{t('contact.hours')}</dt><dd>{b.hours}</dd></div>}
            </dl>
          ) : <p className={s.notice} style={{ marginTop: 18 }} data-testid="contact-not-set">{t('contact.notSet')}</p>}
          {b.social && b.social.length > 0 && (
            <>
              <h2 style={{ marginTop: 32 }}>{t('contact.social')}</h2>
              <ul>{b.social.map((x) => <li key={x.url}><a href={x.url} target="_blank" rel="noopener noreferrer">{SOCIAL_LABELS[x.network] || x.network}</a></li>)}</ul>
            </>
          )}
        </section>
        {hasCompany && (
          <section className={s.block} aria-labelledby="ct-company">
            <h2 id="ct-company">{t('contact.company')}</h2>
            <dl>
              {b.legalName && <div><dt>{t('contact.company')}</dt><dd>{b.legalName}</dd></div>}
              {b.taxId && <div><dt>{t('contact.tin')}</dt><dd>{b.taxId}</dd></div>}
              {b.registrationNumber && <div><dt>{t('contact.reg')}</dt><dd>{b.registrationNumber}</dd></div>}
              {b.legalAddress && <div><dt>{t('contact.legalAddress')}</dt><dd>{b.legalAddress}</dd></div>}
            </dl>
          </section>
        )}
        {policies.length > 0 && (
          <section className={s.block} aria-labelledby="ct-policies">
            <h2 id="ct-policies">{t('contact.policies')}</h2>
            <ul>{policies.map((p) => <li key={p.key}><Link to={href(`/policies/${p.key}`)}>{p.title}</Link></li>)}</ul>
            <p style={{ marginTop: 24, fontSize: 13, color: 'var(--c-muted)' }}>{t('footer.pricesAmd')}</p>
            <div style={{ marginTop: 16 }}><PaymentLogos label={t('footer.weAccept')} /></div>
          </section>
        )}
      </div>
    </>
  );
}

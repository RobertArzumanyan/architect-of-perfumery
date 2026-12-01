/**
 * Legal policy pages (Figma 60–65 layout: table of contents + sections), served from the versioned, published
 * policies (Admin → Legal). Public, no sign-in. /policies/:key = current version; /policies/:key/v/:version = an
 * earlier published version, so a customer can always read the exact text they accepted.
 */
import { Fragment } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import s from './legal.module.css';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { LoadingState, ErrorState } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { legalApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { formatDate } from '../../utils/format';
import { usePolicies } from '../../components/legal/Legal';
import NotFound from '../NotFound';

export const POLICY_KEYS = ['terms', 'privacy', 'personal-data', 'cancellation', 'returns', 'delivery'];
/** Old Figma placeholder slugs → the policy that now covers them. */
export const POLICY_ALIASES = { purchase: 'terms', 'gift-card': 'terms', refund: 'returns' };

/** Paragraphs separated by blank lines; "- " lines become a list. */
export function PolicyText({ text }) {
  const blocks = String(text || '').split(/\n{2,}/);
  return blocks.map((b, i) => {
    const lines = b.split('\n');
    if (lines.every((l) => l.startsWith('- '))) return <ul key={i} className={s.list}>{lines.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>;
    const items = lines.filter((l) => l.startsWith('- '));
    if (items.length) {
      const head = lines.filter((l) => !l.startsWith('- ')).join('\n');
      return <Fragment key={i}>{head && <p>{head}</p>}<ul className={s.list}>{items.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul></Fragment>;
    }
    return <p key={i}>{b}</p>;
  });
}

export default function PolicyPage() {
  const { key: rawKey, version } = useParams();
  const { t, href, locale } = useI18n();
  const alias = POLICY_ALIASES[rawKey];
  const key = alias || rawKey;
  const valid = POLICY_KEYS.includes(key) && (!version || /^\d{1,6}$/.test(version));
  const { data, error, refetch } = useApi(valid && !alias ? `legal:${key}:${version || 'current'}:${locale}` : null,
    () => (version ? legalApi.version(key, version) : legalApi.policy(key)));
  const policies = usePolicies();
  if (alias) return <Navigate to={href(`/policies/${key}`)} replace />;
  if (!valid) return <NotFound />;
  if (error && error.status === 404) {
    if (version) return <NotFound />;
    return (
      <>
        <Seo title={t(`policy.${key}`)} />
        <PageTitle eyebrow={t('footer.policies')} title={t(`policy.${key}`)} />
        <div className={`container ${s.page}`}><p className={s.notice} data-testid="policy-not-published">{t('policy.notPublished')}</p></div>
      </>
    );
  }
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const others = policies.filter((p) => p.key !== key);
  return (
    <>
      <Seo title={data.title} description={data.summary} />
      <PageTitle eyebrow={t('footer.policies')} title={data.title} meta={t('policy.version', { version: data.version, date: formatDate(data.publishedAt) })} />
      <div className={`container ${s.page}`} data-testid="policy-page" data-policy={key} data-version={data.version}>
        <nav className={s.toc} aria-label={t('policy.contents')}>
          <p>{t('policy.contents')}</p>
          <ol>{data.sections.map((sec, i) => <li key={i}><a href={`#sec-${i + 1}`}>{sec.title}</a></li>)}</ol>
          {others.length > 0 && <>
            <p className={s.tocOther}>{t('policy.all')}</p>
            <ul>{others.map((p) => <li key={p.key}><Link to={href(`/policies/${p.key}`)}>{p.title}</Link></li>)}</ul>
          </>}
        </nav>
        <article className={s.body}>
          {!data.isCurrent && (
            <p className={s.notice} role="note">{t('policy.oldVersion', { version: data.version, current: data.currentVersion })}{' '}
              <Link to={href(`/policies/${key}`)}>{t('policy.viewCurrent')}</Link></p>
          )}
          {data.summary && <p className={s.summary}>{data.summary}</p>}
          {data.sections.map((sec, i) => (
            <section key={i}>
              <h2 id={`sec-${i + 1}`}>{sec.title}</h2>
              <PolicyText text={sec.body} />
            </section>
          ))}
        </article>
      </div>
    </>
  );
}

/**
 * Merchant (VPOS) compliance building blocks: links to the published legal policies, the mandatory acceptance
 * checkbox for checkout / booking, and the logos of the payment systems that are actually enabled and working.
 * All data comes from GET /public/bootstrap (legal.policies, business, paymentBrands).
 */
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import s from './legal.module.css';
import { Checkbox } from '../ui';
import { useI18n } from '../../i18n';
import { useTheme } from '../../store/ThemeContext';
import { cx } from '../../utils/format';

/** Policies a customer accepts (same sets as the server: legal.service ACCEPTANCE_SETS). */
export const ACCEPT_SETS = {
  order: ['terms', 'returns', 'cancellation', 'delivery', 'privacy', 'personal-data'],
  booking: ['terms', 'cancellation', 'delivery', 'privacy', 'personal-data'],
  register: ['terms', 'privacy', 'personal-data'],
};

/** Published policies from bootstrap: [{ key, version, title }]. */
export function usePolicies() {
  const { bootstrap } = useTheme();
  return (bootstrap && bootstrap.legal && bootstrap.legal.policies) || [];
}

/** The published policies of a set, and the { key: version } map the server expects. */
export function useAcceptance(set) {
  const policies = usePolicies();
  const shown = ACCEPT_SETS[set].map((k) => policies.find((p) => p.key === k)).filter(Boolean);
  const termsPublished = shown.some((p) => p.key === 'terms');
  return { shown, termsPublished, versions: Object.fromEntries(shown.map((p) => [p.key, p.version])) };
}

/** "Lead: Link, Link, Link." — links open in a new tab so the form keeps its state. */
export function PolicyLinks({ policies, lead, className }) {
  const { t, href } = useI18n();
  if (!policies.length) return null;
  return (
    <span className={className}>
      {lead}{' '}
      {policies.map((p, i) => (
        <Fragment key={p.key}>
          {i > 0 && ', '}
          <Link to={href(`/policies/${p.key}`)} target="_blank" rel="noopener" className={s.link}>{p.title}</Link>
        </Fragment>
      ))}
      {t('legal.end')}
    </span>
  );
}

/**
 * Mandatory acceptance before payment / booking. Renders nothing while no Terms are published (the server then
 * refuses orders in production — see legal.service.verifyAcceptance).
 */
export function LegalConsent({ set, checked, onChange, error, testid = 'legal-consent' }) {
  const { t } = useI18n();
  const { shown, termsPublished } = useAcceptance(set);
  if (!termsPublished) return null;
  return (
    <div className={cx(s.consent, error && s.consentError)} data-testid={testid}>
      <Checkbox checked={checked} onChange={onChange} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${testid}-error` : undefined}
        label={<PolicyLinks policies={shown} lead={t('legal.acceptLead')} />} data-testid={`${testid}-box`} />
      {error && <p className={s.error} id={`${testid}-error`} role="alert">{error}</p>}
    </div>
  );
}

/** Logos of payment systems that are enabled AND working (never shown for unavailable methods). */
export function PaymentLogos({ className, label, tone = 'light' }) {
  const { bootstrap } = useTheme();
  const brands = (bootstrap && bootstrap.paymentBrands) || [];
  if (!brands.length) return null;
  return (
    <div className={cx(s.logos, tone === 'dark' && s.logosDark, className)} data-testid="payment-logos">
      {label && <span className={s.logosLabel}>{label}</span>}
      <ul>{brands.map((b) => <li key={b.key}><img src={b.url} alt={b.name} title={b.name} loading="lazy" /></li>)}</ul>
    </div>
  );
}

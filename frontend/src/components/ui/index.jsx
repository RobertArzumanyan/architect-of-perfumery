/** Base UI kit — every element mirrors a Figma 00-Design-System component. */
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import s from './ui.module.css';
import Icon from './Icon';
import { cx } from '../../utils/format';
import { useI18n } from '../../i18n';

export { Icon };

export function Button({ variant = 'primary', size, block, to, className, children, loading, ...rest }) {
  const cls = cx(s.btn, s[variant], size === 'sm' && s.sm, block && s.block, className);
  if (to) return <Link to={to} className={cls} {...rest}>{children}</Link>;
  return <button type="button" className={cls} disabled={rest.disabled || loading} aria-busy={loading || undefined} {...rest}>{loading ? <span className={s.spinner} /> : children}</button>;
}

export function TextLink({ to, children, className, ...rest }) {
  return to ? <Link to={to} className={cx(s.link, className)} {...rest}>{children}</Link> : <button type="button" className={cx(s.link, className)} {...rest}>{children}</button>;
}

export function Field({ label, error, children, className }) {
  const { t } = useI18n();
  return (
    <label className={cx(s.field, error && s.invalid, className)}>
      {label && <span className={s.label}>{label}</span>}
      {children}
      {error && <span className={s.error} role="alert">{t(error)}</span>}
    </label>
  );
}

export function Input({ label, error, className, multiline, ...rest }) {
  const { t } = useI18n();
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <Field label={label} error={error} className={className}>
      <Tag className={s.input} placeholder={rest.placeholder ?? t('form.placeholder')} aria-invalid={!!error} {...rest} />
    </Field>
  );
}

export function Select({ label, error, options, className, ...rest }) {
  return (
    <Field label={label} error={error} className={className}>
      <span className={s.selectWrap}>
        <select className={s.input} {...rest}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <Icon name="chevronDown" className={s.selectIcon} />
      </span>
    </Field>
  );
}

export function Checkbox({ label, checked, onChange, type = 'checkbox', className, ...rest }) {
  return (
    <label className={cx(s.check, className)}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange && onChange(e.target.checked)} {...rest} />
      <span className={type === 'toggle' ? s.toggle : s.box}>{type !== 'toggle' && checked && <Icon name="checkSmall" />}</span>
      {label && <span>{label}</span>}
    </label>
  );
}

export function Radio({ label, checked, onChange, name, value, disabled }) {
  return (
    <label className={s.check} aria-disabled={disabled || undefined} style={disabled ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}>
      <input type="radio" name={name} value={value} checked={!!checked} disabled={disabled} onChange={() => onChange && onChange(value)} />
      <span className={s.radio} />
      <span>{label}</span>
    </label>
  );
}

export function Pill({ active, children, ...rest }) {
  return <button type="button" className={cx(s.pill, active && s.pillActive)} aria-pressed={!!active} {...rest}>{children}</button>;
}

const BADGE_TONE = { delivered: 'success', received: 'success', confirmed: 'warning', shipped: 'warning', pending_payment: 'warning', needs_attention: 'warning', cancelled: 'danger', refunded: 'neutral',
  active: 'success', used: 'neutral', expired: 'neutral', void: 'danger', held: 'warning', completed: 'neutral', no_show: 'danger', published: 'success', draft: 'neutral', archived: 'neutral' };
export function StatusBadge({ status, children, tone }) {
  const { t } = useI18n();
  return <span className={cx(s.badge, s[tone || BADGE_TONE[status] || 'neutral'])}>{children || t(`status.${status}`)}</span>;
}
export function PlaceholderBadge() {
  const { t } = useI18n();
  return <span className={cx(s.badge, s.placeholderBadge)}>{t('common.placeholderBadge')}</span>;
}

export function QuantityStepper({ value, onChange, min = 1, max = 99, size, disabled }) {
  return (
    <span className={cx(s.qty, size === 'sm' && s.qtySm)}>
      <button type="button" aria-label="−" disabled={disabled || value <= min} onClick={() => onChange(value - 1)}><Icon name="minus" /></button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="+" disabled={disabled || value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" /></button>
    </span>
  );
}

function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
}

/** Drawers that Figma shows under the header (cart 33, filter 30) pass belowHeader: the panel and scrim start at the header's bottom edge. */
export function Drawer({ open, onClose, side = 'right', label, belowHeader, children }) {
  useEscape(open, onClose);
  const [top, setTop] = useState(0);
  useEffect(() => {
    if (!open || !belowHeader) { setTop(0); return; }
    const h = document.querySelector('header');
    setTop(h ? Math.max(0, Math.round(h.getBoundingClientRect().bottom)) : 0);
  }, [open, belowHeader]);
  if (!open) return null;
  return createPortal(
    <>
      <div className={s.scrim} style={{ top }} onClick={onClose} />
      <aside className={cx(s.drawer, side === 'left' ? s.drawerLeft : s.drawerRight)} style={{ top }} role="dialog" aria-modal="true" aria-label={label}>{children}</aside>
    </>, document.body);
}

export function Modal({ open, onClose, title, wide, children }) {
  useEscape(open, onClose);
  const id = useId();
  if (!open) return null;
  return createPortal(
    <>
      <div className={s.scrim} onClick={onClose} />
      <div className={cx(s.modal, wide && s.modalWide)} role="dialog" aria-modal="true" aria-labelledby={title ? id : undefined}>
        {title && (
          <div className={s.modalHead}>
            <h2 id={id} className={s.modalTitle}>{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
          </div>
        )}
        {children}
      </div>
    </>, document.body);
}

export function Spinner() { return <span className={s.spinner} role="status" aria-label="Loading" />; }

export function LoadingState() { return <div className={s.state}><Spinner /></div>; }

export function ErrorState({ error, onRetry }) {
  const { t } = useI18n();
  return (
    <div className={s.state} role="alert">
      <p className={s.stateTitle}>{t('common.error')}</p>
      {error && error.message && <p>{error.message}</p>}
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}

export function EmptyState({ title, text, action }) {
  return (
    <div className={s.state}>
      <p className={s.stateTitle}>{title}</p>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Alert({ tone = 'error', children }) {
  return <div className={cx(s.alert, tone === 'error' ? s.alertError : tone === 'warn' ? s.alertWarn : s.alertInfo)} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export function Skeleton({ style }) { return <div className={s.skeleton} style={style} aria-hidden="true" />; }

export function Pagination({ page, totalPages, onChange }) {
  if (!totalPages || totalPages <= 1) return null;
  const pages = Array.from({ length: totalPages }, (_, i) => i + 1).filter((p) => Math.abs(p - page) <= 2 || p === 1 || p === totalPages);
  return (
    <nav className={s.pagination} aria-label="Pagination">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Previous">‹</button>
      {pages.map((p) => <button key={p} type="button" aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)}>{p}</button>)}
      <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)} aria-label="Next">›</button>
    </nav>
  );
}

export function Price({ amount }) {
  return <span>{String(Math.round(amount || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ֏</span>;
}

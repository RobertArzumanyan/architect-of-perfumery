/** 71 Personal info, 80 Settings (+ delete account), 81 Password. */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import s from './account.module.css';
import { Button, Input, Checkbox, Radio, Alert, LoadingState, ErrorState, Modal } from '../../components/ui';
import { useApi, setCache } from '../../hooks/useApi';
import { useForm } from '../../hooks/useForm';
import { accountApi, adminApi } from '../../services/endpoints';
import { useAuth } from '../../store/AuthContext';
import { useTheme } from '../../store/ThemeContext';
import { useI18n } from '../../i18n';

function useSaved() {
  const [saved, setSaved] = useState(false);
  return [saved, () => { setSaved(true); setTimeout(() => setSaved(false), 2500); }];
}

function PersonalForm({ profile }) {
  const { t } = useI18n();
  const { refresh } = useAuth();
  const [saved, flash] = useSaved();
  const [error, setError] = useState(null);
  const form = useForm(useMemo(() => z.object({
    firstName: z.string().trim().min(1, 'validation.required').max(100), lastName: z.string().trim().min(1, 'validation.required').max(100),
    phone: z.string().trim().max(40).optional(), birthDate: z.string().optional(),
  }), []), { firstName: profile.firstName || '', lastName: profile.lastName || '', phone: profile.phone || '', birthDate: profile.birthDate || '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { setCache('account:profile', await accountApi.updateProfile({ ...v, phone: v.phone || null, birthDate: v.birthDate || null })); refresh(); flash(); }
    catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <Input label={t('form.firstName')} autoComplete="given-name" {...form.bind('firstName')} />
      <Input label={t('form.lastName')} autoComplete="family-name" {...form.bind('lastName')} />
      <Input className={s.full} label={t('form.email')} value={profile.email} disabled readOnly />
      <Input label={t('form.phone')} type="tel" autoComplete="tel" {...form.bind('phone')} />
      <Input label={t('form.birthDate')} type="date" {...form.bind('birthDate')} />
      {error && <div className={s.full}><Alert>{error}</Alert></div>}
      <div className={s.actions}><Button type="submit" loading={form.submitting}>{t('form.save')}</Button>{saved && <span role="status" className="muted" style={{ alignSelf: 'center' }}>{t('account.saved')}</span>}</div>
    </form>
  );
}

export function Personal() {
  const { data, error, refetch } = useApi('account:profile', () => accountApi.profile());
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  return data ? <PersonalForm profile={data} /> : <LoadingState />;
}

export function Settings() {
  const { t, switchTo } = useI18n();
  const navigate = useNavigate();
  const { logout, can } = useAuth();
  const { theme, refresh: refreshTheme } = useTheme();
  // «Ամանորյա առաջարկներ»: for staff allowed to switch the theme (theme.toggle) this toggle IS the global Christmas Mode
  // (same API as the admin top-bar switch: saved in site_settings, applied to every visitor). For customers it stays
  // their personal holiday-offers preference — a customer can never change the site's theme.
  const controlsTheme = can('theme.toggle');
  const [themeBusy, setThemeBusy] = useState(false);
  const [themeError, setThemeError] = useState(null);
  const { data, error, refetch } = useApi('account:profile', () => accountApi.profile());
  const [confirm, setConfirm] = useState(false);
  const [pw, setPw] = useState('');
  const [delError, setDelError] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const set = async (patch) => setCache('account:profile', await accountApi.updateSettings(patch));
  const setChristmas = async (enabled) => {
    setThemeBusy(true); setThemeError(null);
    try { await adminApi.put('/settings/christmas-mode', { enabled }); await refreshTheme(); } // applied here at once; other visitors pick it up on their next theme check
    catch (e) { setThemeError(e.message); } finally { setThemeBusy(false); }
  };
  const del = async () => {
    setDelError(null);
    try { await accountApi.deleteAccount({ password: pw }); await logout(); navigate('/'); } catch (e) { setDelError(e.message); }
  };
  return (
    <>
      <div className={s.toggles}>
        {[['notifyEmail', 'account.notifyEmail'], ['notifySms', 'account.notifySms'], ['newsletter', 'account.newsletter'], ['holidayOffers', 'account.holidayOffers']].map(([k, label]) => (
          k === 'holidayOffers' && controlsTheme
            ? <Checkbox key={k} type="toggle" label={t(label)} checked={theme === 'christmas'} disabled={themeBusy} onChange={setChristmas} data-testid="christmas-mode-toggle" />
            : <Checkbox key={k} type="toggle" label={t(label)} checked={data.settings[k]} onChange={(v) => set({ [k]: v })} />
        ))}
      </div>
      {controlsTheme && <p className="muted" style={{ marginTop: 8, fontSize: 13 }}>{t('account.holidayOffersAdminHint')}</p>}
      {themeError && <Alert>{themeError}</Alert>}
      <h3 className={s.h2}>{t('account.chooseLanguage')}</h3>
      <div className={s.toggles} role="radiogroup">
        {['hy', 'ru', 'en'].map((l) => <Radio key={l} name="locale" value={l} checked={data.locale === l} label={{ hy: 'Հայերեն', ru: 'Русский', en: 'English' }[l]} onChange={async (v) => { await set({ locale: v }); switchTo(v); }} />)}
      </div>
      <div className={s.danger}>
        <Button variant="danger" onClick={() => setConfirm(true)}>{t('account.deleteAccount')}</Button>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)}>
        <div style={{ padding: 32 }}>
          <h2 style={{ fontSize: 24 }}>{t('account.deleteAccount')}</h2>
          <p className="muted" style={{ marginTop: 12 }}>{t('account.deleteConfirm')}</p>
          <div style={{ marginTop: 20 }}><Input label={t('form.password')} type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></div>
          {delError && <Alert>{delError}</Alert>}
          <div style={{ display: 'flex', gap: 12, marginTop: 20 }}><Button variant="secondary" onClick={() => setConfirm(false)}>{t('form.cancel')}</Button><Button variant="danger" disabled={!pw} onClick={del}>{t('account.delete')}</Button></div>
        </div>
      </Modal>
    </>
  );
}

export function Password() {
  const { t } = useI18n();
  const [saved, flash] = useSaved();
  const [error, setError] = useState(null);
  const form = useForm(useMemo(() => z.object({ currentPassword: z.string().min(1, 'validation.required'), newPassword: z.string().min(8, 'validation.passwordMin'), repeat: z.string() })
    .refine((v) => v.newPassword === v.repeat, { path: ['repeat'], message: 'validation.passwordsMismatch' }), []), { currentPassword: '', newPassword: '', repeat: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await accountApi.changePassword({ currentPassword: v.currentPassword, newPassword: v.newPassword }); form.reset(); flash(); }
    catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <form className={s.form} onSubmit={submit} noValidate>
      <Input className={s.full} label={t('account.currentPassword')} type="password" autoComplete="current-password" {...form.bind('currentPassword')} />
      <Input label={t('auth.newPassword')} type="password" autoComplete="new-password" {...form.bind('newPassword')} />
      <Input label={t('auth.repeatPassword')} type="password" autoComplete="new-password" {...form.bind('repeat')} />
      {error && <div className={s.full}><Alert>{error}</Alert></div>}
      <div className={s.actions}><Button type="submit" loading={form.submitting}>{t('account.changePassword')}</Button>{saved && <span role="status" className="muted" style={{ alignSelf: 'center' }}>{t('account.saved')}</span>}</div>
    </form>
  );
}

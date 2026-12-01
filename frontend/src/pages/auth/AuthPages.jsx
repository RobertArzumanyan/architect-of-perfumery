/** 50 Login, 51 Register, 52 Forgot password and the reset form opened from the e-mail link. */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import s from './auth.module.css';
import AuthShell from './AuthShell';
import { Button, Input, Alert } from '../../components/ui';
import { useForm } from '../../hooks/useForm';
import { useAuth } from '../../store/AuthContext';
import { authApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';
import { PolicyLinks, useAcceptance } from '../../components/legal/Legal';

const email = z.string().trim().email('validation.email');
const password = z.string().min(8, 'validation.passwordMin').max(200);

/** Only same-site relative paths are accepted as ?next= targets (no open redirects). */
const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : null);

function useSubmitError() {
  const [error, setError] = useState(null);
  return [error, setError];
}

export function Login() {
  const { t, href } = useI18n();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useSubmitError();
  const form = useForm(z.object({ email, password: z.string().min(1, 'validation.required') }), { email: '', password: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await login(v); navigate(safeNext(params.get('next')) || href('/account')); } catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <AuthShell title={t('auth.login')} lead={t('auth.loginText')}>
      <form onSubmit={submit} noValidate>
        <div className={s.fields}>
          <Input label={t('form.email')} type="email" autoComplete="email" {...form.bind('email')} />
          <Input label={t('form.password')} type="password" autoComplete="current-password" placeholder="••••••••" {...form.bind('password')} />
        </div>
        {error && <div className={s.alert}><Alert>{error}</Alert></div>}
        <Button type="submit" block className={s.submit} loading={form.submitting}>{t('auth.loginCta')}</Button>
      </form>
      <div className={s.links}>
        <Link to={href('/forgot-password')}>{t('auth.forgot')}</Link>
        <Link to={href('/register')}>{t('auth.noAccountLink')}</Link>
      </div>
    </AuthShell>
  );
}

export function Register() {
  const { t, href, locale } = useI18n();
  const { register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useSubmitError();
  const form = useForm(z.object({ firstName: z.string().trim().min(1, 'validation.required').max(100), lastName: z.string().trim().min(1, 'validation.required').max(100), email, password }),
    { firstName: '', lastName: '', email: '', password: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await register({ ...v, locale }); navigate(href('/account')); } catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <AuthShell title={t('auth.register')} lead={t('auth.registerText')}>
      <form onSubmit={submit} noValidate>
        <div className={s.fields}>
          <Input label={t('form.firstName')} autoComplete="given-name" {...form.bind('firstName')} />
          <Input label={t('form.lastName')} autoComplete="family-name" {...form.bind('lastName')} />
          <Input label={t('form.email')} type="email" autoComplete="email" {...form.bind('email')} />
          <Input label={t('form.password')} type="password" autoComplete="new-password" placeholder="••••••••" {...form.bind('password')} />
        </div>
        {error && <div className={s.alert}><Alert>{error}</Alert></div>}
        <Button type="submit" block className={s.submit} loading={form.submitting}>{t('auth.registerCta')}</Button>
        <RegisterLegal />
      </form>
      <div className={s.links}><Link to={href('/login')}>{t('auth.haveAccountLink')}</Link></div>
    </AuthShell>
  );
}

export function ForgotPassword() {
  const { t, href } = useI18n();
  const [sent, setSent] = useState(false);
  const [error, setError] = useSubmitError();
  const form = useForm(z.object({ email }), { email: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await authApi.forgot(v); setSent(true); } catch (e) { setError(e.message); }
  });
  return (
    <AuthShell title={t('auth.forgotTitle')} lead={t('auth.forgotText')} seo={t('auth.forgot')}>
      {sent ? <div className={s.alert}><Alert tone="info">{t('auth.linkSent')}</Alert></div> : (
        <form onSubmit={submit} noValidate>
          <div className={s.fields}><Input label={t('form.email')} type="email" autoComplete="email" {...form.bind('email')} /></div>
          {error && <div className={s.alert}><Alert>{error}</Alert></div>}
          <Button type="submit" block className={s.submit} loading={form.submitting}>{t('auth.sendLink')}</Button>
        </form>
      )}
      <div className={s.links}><Link to={href('/login')}>{t('auth.backToLogin')}</Link></div>
    </AuthShell>
  );
}

export function ResetPassword() {
  const { token } = useParams();
  const { t, href } = useI18n();
  const [done, setDone] = useState(false);
  const [error, setError] = useSubmitError();
  const form = useForm(z.object({ password, repeat: z.string() }).refine((v) => v.password === v.repeat, { path: ['repeat'], message: 'validation.passwordsMismatch' }), { password: '', repeat: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await authApi.reset({ token, password: v.password }); setDone(true); } catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <AuthShell title={t('auth.resetTitle')} lead={done ? null : t('auth.resetText')}>
      {done ? <div className={s.alert}><Alert tone="info">{t('auth.resetDone')}</Alert></div> : (
        <form onSubmit={submit} noValidate>
          <div className={s.fields}>
            <Input label={t('auth.newPassword')} type="password" autoComplete="new-password" {...form.bind('password')} />
            <Input label={t('auth.repeatPassword')} type="password" autoComplete="new-password" {...form.bind('repeat')} />
          </div>
          {error && <div className={s.alert}><Alert>{error}</Alert></div>}
          <Button type="submit" block className={s.submit} loading={form.submitting}>{t('auth.setPassword')}</Button>
        </form>
      )}
      <div className={s.links}><Link to={href('/login')}>{t('auth.backToLogin')}</Link></div>
    </AuthShell>
  );
}

/** Link from the verification e-mail: confirms the address and shows the result (verified / already / expired / invalid). */
export function VerifyEmail() {
  const { token } = useParams();
  const { t, href } = useI18n();
  const { user, refresh, ready } = useAuth();
  const [state, setState] = useState({ status: 'loading' });
  const ran = useRef(false);
  useEffect(() => {
    // Wait for the session check: a signed-in browser needs its CSRF token before this POST (otherwise 403).
    if (!ready || ran.current) return; ran.current = true; // one request even in React StrictMode
    authApi.verifyEmail(token)
      .then((r) => { setState({ status: r.status }); refresh().catch(() => {}); })
      .catch((e) => setState({ status: e.code === 'VERIFICATION_TOKEN_EXPIRED' ? 'expired' : e.status === 400 ? 'invalid' : 'error', message: e.message }));
  }, [token, refresh, ready]);
  const ok = state.status === 'verified' || state.status === 'already_verified';
  return (
    <AuthShell title={t('verify.title')} lead={null}>
      <div className={s.alert} data-testid="verify-result" data-status={state.status}>
        {state.status === 'loading' ? <p>{t('common.loading')}</p>
          : <Alert tone={ok ? 'info' : 'error'}>{ok ? t(`verify.${state.status}`) : state.status === 'error' ? (state.message || t('common.error')) : t(`verify.${state.status}`)}</Alert>}
      </div>
      {(state.status === 'expired' || state.status === 'invalid') && (user ? <ResendVerification /> : <p className={s.links}>{t('verify.signInToResend')}</p>)}
      <div className={s.links}><Link to={href(user ? '/account' : '/login')}>{t(user ? 'verify.toAccount' : 'auth.backToLogin')}</Link></div>
    </AuthShell>
  );
}

/** "Send the confirmation e-mail again" (server: once a minute + auth rate limit). */
export function ResendVerification({ compact }) {
  const { t } = useI18n();
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { const r = await authApi.resendVerification(); setSt({ tone: 'info', text: t(r.status === 'already_verified' ? 'verify.already_verified' : 'verify.sent') }); }
    catch (e) { setSt({ tone: 'error', text: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className={compact ? undefined : s.alert} data-testid="verify-resend">
      <Button variant="secondary" size="sm" loading={busy} onClick={send}>{t('verify.resend')}</Button>
      {st && <div style={{ marginTop: 10 }}><Alert tone={st.tone}>{st.text}</Alert></div>}
    </div>
  );
}

/** Personal data notice under "Create account" (links to the published privacy documents). */
function RegisterLegal() {
  const { t } = useI18n();
  const { shown } = useAcceptance('register');
  if (!shown.length) return null;
  return <p style={{ marginTop: 16, fontSize: 13, lineHeight: '20px', color: 'var(--c-muted)' }} data-testid="register-legal"><PolicyLinks policies={shown} lead={t('legal.registerLead')} /></p>;
}

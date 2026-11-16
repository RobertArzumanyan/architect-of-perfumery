/** 50 Login, 51 Register, 52 Forgot password and the reset form opened from the e-mail link. */
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import s from './auth.module.css';
import AuthShell from './AuthShell';
import { Button, Input, Alert } from '../../components/ui';
import { useForm } from '../../hooks/useForm';
import { useAuth } from '../../store/AuthContext';
import { authApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';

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

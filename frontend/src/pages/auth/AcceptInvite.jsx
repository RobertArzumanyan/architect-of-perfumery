/** A5 invitation link: the invited staff member sets their name and password, then lands in the admin. */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import s from './auth.module.css';
import AuthShell from './AuthShell';
import { Button, Input, Alert } from '../../components/ui';
import { useForm } from '../../hooks/useForm';
import { authApi } from '../../services/endpoints';
import { useAuth } from '../../store/AuthContext';
import { useI18n } from '../../i18n';

export default function AcceptInvite() {
  const { token } = useParams();
  const { t } = useI18n();
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState(null);
  const form = useForm(z.object({ firstName: z.string().trim().min(1, 'validation.required'), lastName: z.string().trim().min(1, 'validation.required'), password: z.string().min(8, 'validation.passwordMin') }),
    { firstName: '', lastName: '', password: '' });
  const submit = form.handleSubmit(async (v) => {
    setError(null);
    try { await authApi.acceptInvite({ token, ...v }); await refresh(); navigate('/admin'); } catch (e) { if (!form.applyServerErrors(e)) setError(e.message); }
  });
  return (
    <AuthShell title="ADMIN" lead={t('auth.registerText')}>
      <form onSubmit={submit} noValidate>
        <div className={s.fields}>
          <Input label={t('form.firstName')} {...form.bind('firstName')} />
          <Input label={t('form.lastName')} {...form.bind('lastName')} />
          <Input label={t('form.password')} type="password" autoComplete="new-password" {...form.bind('password')} />
        </div>
        {error && <div className={s.alert}><Alert>{error}</Alert></div>}
        <Button type="submit" block className={s.submit} loading={form.submitting}>{t('auth.registerCta')}</Button>
      </form>
    </AuthShell>
  );
}

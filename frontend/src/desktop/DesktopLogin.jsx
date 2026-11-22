/**
 * Desktop sign-in: same administrator accounts, same /auth/login endpoint and the same form validation as the web.
 * The desktop main process keeps the returned session token encrypted by Windows (DPAPI) and never hands it to
 * this page. Also lets the administrator set the Backend address (HTTPS only, validated in the main process).
 */
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { Button, Input, Alert } from '../components/ui';
import { useForm } from '../hooks/useForm';
import { useAuth } from '../store/AuthContext';
import { authApi } from '../services/endpoints';
import { desktop } from './desktop';
import { useDesktopConnection } from './DesktopBridge';
import logoWhite from '../assets/figma/logo/logo-white.png';
import s from './desktop.module.css';

const safeNext = (n) => (n && /^\/admin(\/|$)/.test(n) && !n.startsWith('//') ? n : null);
const schema = z.object({ email: z.string().trim().email('validation.email'), password: z.string().min(1, 'validation.required') });

export default function DesktopLogin() {
  const { user, ready, isAdmin, login, logout } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const conn = useDesktopConnection();
  const [server, setServer] = useState(null);
  const [editServer, setEditServer] = useState(params.get('settings') === '1');
  const [serverInput, setServerInput] = useState('');
  const [serverError, setServerError] = useState(null);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const form = useForm(schema, { email: '', password: '' });

  useEffect(() => {
    if (!desktop) return;
    desktop.getServer().then((v) => { setServer(v); setServerInput(v || ''); if (!v) setEditServer(true); });
    desktop.info().then(setInfo).catch(() => {});
  }, []);

  if (!desktop) return <Navigate to="/login" replace />;
  if (ready && user && isAdmin && !editServer) return <Navigate to={safeNext(params.get('next')) || '/admin'} replace />;

  const saveServer = async () => {
    setServerError(null);
    const r = await desktop.setServer(serverInput);
    if (!r || !r.ok) { setServerError((r && r.message) || 'Սերվերի հասցեն սխալ է։'); return false; }
    setServer(r.server); setServerInput(r.server); setEditServer(false);
    return true;
  };

  const submit = form.handleSubmit(async (v) => {
    setError(null);
    if (editServer && !(await saveServer())) return;
    try {
      await login(v);
      const me = await authApi.me();
      if (!me.permissions || !me.permissions.length) {
        await logout();
        setError('Այս հաշիվը ադմինիստրատորի իրավունքներ չունի։ Desktop ծրագիրը նախատեսված է միայն աշխատակիցների համար։');
        return;
      }
      navigate(safeNext(params.get('next')) || '/admin', { replace: true });
    } catch (e) {
      if (e.code === 'NETWORK_ERROR') setError('Սերվերի հետ կապ չկա։ Ստուգեք ինտերնետը կամ սերվերի հասցեն և փորձեք կրկին։');
      else if (!form.applyServerErrors(e)) setError(e.message);
    }
  });

  const offline = conn.state === 'offline' || conn.state === 'degraded';
  return (
    <div className={s.login} data-testid="desktop-login">
      <section className={s.hero}>
        <img src={logoWhite} alt="" />
        <div>
          <small>Desktop Admin</small>
          <h1>Architect of Perfumery</h1>
          <p>Նույն ադմին վահանակը, նույն տվյալները՝ Windows-ի համար։ Բոլոր փոփոխությունները պահպանվում են կայքի սերվերում։</p>
        </div>
      </section>
      <section className={s.panel}>
        <div className={s.card}>
          <h2>Մուտք</h2>
          <p className={s.lead}>Մուտք գործեք կայքի ադմինիստրատորի հաշվով։</p>
          {editServer ? (
            <div className={s.fields}>
              <Input label="Սերվերի հասցե" value={serverInput} onChange={(e) => setServerInput(e.target.value)} placeholder="https://architectofperfumery.am" error={serverError || undefined} data-testid="desktop-server" spellCheck={false} />
              {server && <button type="button" className={s.linkBtn} onClick={() => { setEditServer(false); setServerInput(server); setServerError(null); }}>Չեղարկել</button>}
              {!form.values.email && <Button variant="secondary" onClick={saveServer} data-testid="desktop-server-save">Պահպանել հասցեն</Button>}
            </div>
          ) : (
            <div className={s.serverRow}>
              <code title={server || ''}>{server || '—'}</code>
              <button type="button" className={s.linkBtn} onClick={() => setEditServer(true)} data-testid="desktop-server-edit">Փոխել</button>
            </div>
          )}
          {offline && !editServer && <div style={{ marginBottom: 14 }}><Alert tone="warn">Սերվերը հիմա հասանելի չէ։ Մուտքը հնարավոր կլինի կապի վերականգնումից հետո։</Alert></div>}
          <form onSubmit={submit} noValidate>
            <div className={s.fields}>
              <Input label="Էլ. փոստ" type="email" autoComplete="username" placeholder="admin@architectofperfumery.am" {...form.bind('email')} data-testid="desktop-email" />
              <Input label="Գաղտնաբառ" type="password" autoComplete="current-password" placeholder="••••••••" {...form.bind('password')} data-testid="desktop-password" />
            </div>
            {error && <div style={{ marginBottom: 14 }}><Alert>{error}</Alert></div>}
            <Button type="submit" block loading={form.submitting} data-testid="desktop-submit">Մուտք գործել</Button>
          </form>
          <p className={s.meta}>
            {info ? `Տարբերակ ${info.version} · ` : ''}
            {info && !info.secureStorage ? 'Սեսիան չի պահպանվի ծրագիրը փակելուց հետո (համակարգային գաղտնագրումը հասանելի չէ)։' : 'Սեսիան պահպանվում է Windows-ի գաղտնագրված պահոցում. գաղտնաբառը չի պահվում։'}
          </p>
        </div>
      </section>
    </div>
  );
}

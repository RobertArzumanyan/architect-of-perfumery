/** A3 Content, A4 Homepage, A5 Users & Roles, A6 Notifications, A7 Settings, A8 Payment settings, A9 Delivery settings. */
import { useState } from 'react';
import s from './admin.module.css';
import { AdminHead, ListBody, useAdminList, ResourcePage, DataTable, EntityModal, fmt } from './kit';
import { Button, Checkbox, Input, Alert, LoadingState, ErrorState } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { adminApi } from '../../services/endpoints';
import { useTheme } from '../../store/ThemeContext';
import { formatDate } from '../../utils/format';

export const Content = () => (
  <ResourcePage title="Content" path="/pages" createLabel="Նոր էջ" statuses={['draft', 'published']}
    columns={[{ key: 'title', label: 'Վերնագիր' }, { key: 'slug', label: 'Slug' }, { key: 'template', label: 'Template' }, { key: 'status', label: 'Status' },
      { key: 'is_placeholder', label: 'Placeholder', render: fmt.bool }, { key: 'updated_at', label: 'Թարմացվել է', render: fmt.date }]}
    fields={[{ name: 'slug', label: 'Slug' }, { name: 'template', label: 'Template' },
      { name: 'tr.hy.title', label: 'Վերնագիր (HY)' }, { name: 'tr.en.title', label: 'Title (EN)' },
      { name: 'tr.hy.seo_title', label: 'SEO title (HY)', nullable: true }, { name: 'tr.en.seo_title', label: 'SEO title (EN)', nullable: true },
      { name: 'tr.hy.seo_description', label: 'SEO description (HY)', type: 'textarea', nullable: true }, { name: 'tr.en.seo_description', label: 'SEO description (EN)', type: 'textarea', nullable: true },
      { name: 'is_placeholder', label: 'Placeholder content', type: 'toggle' }]} />
);

/** A4: order and visibility of homepage sections per theme; "Publish" saves the order. */
export function Homepage() {
  const [theme, setTheme] = useState('regular');
  const { data, error, refetch } = useApi(`admin:homepage:${theme}`, () => adminApi.get('/homepage', { theme }), { staleMs: 0 });
  const [order, setOrder] = useState(null);
  const [msg, setMsg] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const sections = order || ((data && (data.items || data.sections || data)) || []).filter((x) => !theme || !x.theme || x.theme === theme);
  const move = (i, k) => { const a = [...sections]; const [x] = a.splice(i, 1); a.splice(i + k, 0, x); setOrder(a); };
  const publish = async () => { await adminApi.put('/homepage/order', { theme, sectionIds: sections.map((x) => x.id) }); setOrder(null); setMsg('Պահպանված է'); invalidate('homepage:'); refetch(); };
  const toggle = async (x) => { await adminApi.patch(`/homepage/sections/${x.id}`, { is_visible: !x.is_visible }); setOrder(null); invalidate('homepage:'); refetch(); };
  return (
    <>
      <AdminHead title="Homepage">
        {['regular', 'christmas'].map((t) => <Button key={t} variant={theme === t ? 'primary' : 'secondary'} onClick={() => { setTheme(t); setOrder(null); }}>{t === 'regular' ? 'Regular' : 'Christmas'}</Button>)}
        <Button onClick={publish} disabled={!order}>Հրապարակել</Button>
      </AdminHead>
      {msg && <Alert tone="info">{msg}</Alert>}
      {!data ? <LoadingState /> : (
        <DataTable rows={sections} columns={[
          { key: 'key', label: 'Section' }, { key: 'is_placeholder', label: 'Placeholder', render: fmt.bool },
          { key: 'is_visible', label: 'Visible', render: (v, x) => <Checkbox type="toggle" checked={v} onChange={() => toggle(x)} /> },
          { key: 'id', label: '', render: (v, x) => { const i = sections.indexOf(x); return <span style={{ display: 'flex', gap: 6 }}><Button size="sm" variant="secondary" disabled={i === 0} onClick={() => move(i, -1)}>↑</Button><Button size="sm" variant="secondary" disabled={i === sections.length - 1} onClick={() => move(i, 1)}>↓</Button></span>; } },
        ]} />
      )}
    </>
  );
}

export function UsersRoles() {
  const list = useAdminList('/users');
  const { data: roles } = useApi('admin:roles', () => adminApi.get('/roles'));
  const [invite, setInvite] = useState(false);
  const roleOptions = ((roles && (roles.roles || roles.items)) || []).map((r) => ({ value: String(r.id), label: r.name || r.key }));
  return (
    <>
      <AdminHead title="Users & Roles"><Button onClick={() => setInvite(true)}>Հրավիրել</Button></AdminHead>
      <ListBody list={list} columns={[{ key: 'email', label: 'Էլ. հասցե' }, { key: 'first_name', label: 'Անուն', render: (v, r) => `${v || ''} ${r.last_name || ''}` },
        { key: 'roles', label: 'Դերեր', render: (v) => (Array.isArray(v) ? v.join(', ') : v) }, { key: 'is_active', label: 'Ակտիվ', render: fmt.bool }, { key: 'last_login_at', label: 'Վերջին մուտք', render: fmt.date }]} />
      {invite && <EntityModal open title="Հրավիրել" onClose={() => setInvite(false)} fields={[{ name: 'email', label: 'Էլ. հասցե', full: true }, { name: 'roleId', label: 'Դեր', type: 'select', options: roleOptions, full: true }]}
        initial={{}} save={(b) => adminApi.post('/users/invite', { email: b.email, roleId: Number(b.roleId) })} />}
    </>
  );
}

export function Notifications() {
  const list = useAdminList('/notifications');
  const read = async (r) => { if (!r.read_at) { await adminApi.post(`/notifications/${r.id}/read`); invalidate('admin:'); } };
  return (
    <>
      <AdminHead title="Notifications" />
      <ListBody list={list} onRowClick={read} columns={[{ key: 'type', label: 'Տեսակ' }, { key: 'payload', label: 'Մանրամասներ', render: (v) => (v ? Object.entries(v).map(([k, x]) => `${k}: ${x}`).join(' · ') : '') },
        { key: 'created_at', label: 'Ամսաթիվ', render: fmt.date }, { key: 'read_at', label: 'Կարդացված', render: fmt.bool }]} />
    </>
  );
}

/** A7: Christmas Mode (global, every visitor), store settings and the open business decisions D01–D36. */
export function Settings() {
  const { theme, refresh } = useTheme();
  const { data, error, refetch } = useApi('admin:settings', () => adminApi.get('/settings'), { staleMs: 0 });
  const { data: rules } = useApi('admin:rules', () => adminApi.get('/settings/business-rules'), { staleMs: 0 });
  const [edit, setEdit] = useState(false);
  const [msg, setMsg] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const setXmas = async (enabled) => { await adminApi.put('/settings/christmas-mode', { enabled }); await refresh(); refetch(); setMsg(enabled ? 'Christmas Mode ON — բոլոր այցելուների համար' : 'Regular theme — բոլոր այցելուների համար'); };
  return (
    <>
      <AdminHead title="Settings"><Button onClick={() => setEdit(true)}>Խմբագրել</Button></AdminHead>
      {msg && <Alert tone="info">{msg}</Alert>}
      <div className={s.toggleRow}><div><strong style={{ fontWeight: 500 }}>Christmas Mode</strong><p className="muted" style={{ fontSize: 13 }}>Ամբողջ կայքի թեման բոլոր այցելուների համար</p></div><Checkbox type="toggle" checked={theme === 'christmas'} onChange={setXmas} /></div>
      <div className={s.toggleRow}><span>Store name</span><span>{data.store_name}</span></div>
      <div className={s.toggleRow}><span>Contact email</span><span>{data.contact_email || '—'}</span></div>
      <div className={s.toggleRow}><span>Launch mode (hide placeholders)</span><span>{fmt.bool(data.launch_mode)}</span></div>
      <div className={s.toggleRow}><span>Holiday countdown</span><span>{data.holiday_countdown_at ? formatDate(data.holiday_countdown_at) : '—'}</span></div>
      <div className={s.toggleRow}><span>Online-payment stock hold (min)</span><span>{data.reservation_ttl_minutes}</span></div>
      <h3 className={s.sub} style={{ marginTop: 32 }}>Business rules awaiting approval (D01–D36)</h3>
      {rules && <DataTable rows={rules.items} columns={[{ key: 'key', label: 'Key' }, { key: 'decision_id', label: 'D' }, { key: 'value', label: 'Value', render: (v) => JSON.stringify(v) }, { key: 'approved', label: 'Approved', render: fmt.bool }, { key: 'description', label: 'Proposal' }]} />}
      {edit && <EntityModal open title="Settings" onClose={() => { setEdit(false); refetch(); }} initial={{ ...data, holiday_countdown_at: data.holiday_countdown_at ? data.holiday_countdown_at.slice(0, 16) : '' }}
        fields={[{ name: 'store_name', label: 'Store name' }, { name: 'contact_email', label: 'Contact email', nullable: true }, { name: 'holiday_countdown_at', label: 'Holiday countdown', type: 'datetime' },
          { name: 'reservation_ttl_minutes', label: 'Stock hold (min)', type: 'number' }, { name: 'launch_mode', label: 'Launch mode', type: 'toggle' }]}
        save={(b) => adminApi.patch('/settings', { ...b, holiday_countdown_at: b.holiday_countdown_at ? new Date(b.holiday_countdown_at).toISOString() : null })} />}
    </>
  );
}

/** A8: toggles and public ids only — secrets live in environment variables, never in the database or this form. */
export function Payments() {
  const { data, error, refetch } = useApi('admin:payments', () => adminApi.get('/settings/payments'), { staleMs: 0 });
  const [err, setErr] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const toggle = async (p, v) => { setErr(null); try { await adminApi.patch(`/settings/payments/${p}`, { is_enabled: v }); refetch(); } catch (e) { setErr(e.message); } };
  return (
    <>
      <AdminHead title="Payment settings" />
      {err && <Alert>{err}</Alert>}
      {data.items.map((p) => (
        <div key={p.provider} className={s.toggleRow}>
          <div><strong style={{ fontWeight: 500 }}>{p.provider}</strong><p className="muted" style={{ fontSize: 13 }}>{p.ready ? 'Credentials present (environment)' : 'Credentials missing — set them in the server environment'}</p></div>
          <Checkbox type="toggle" checked={p.is_enabled} onChange={(v) => toggle(p.provider, v)} />
        </div>
      ))}
    </>
  );
}

export function Delivery() {
  const { data, error, refetch } = useApi('admin:delivery', () => adminApi.get('/settings/delivery'), { staleMs: 0 });
  const [edit, setEdit] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <AdminHead title="Delivery settings" />
      <DataTable rows={data.methods} onRowClick={setEdit} columns={[{ key: 'key', label: 'Key' }, { key: 'translations', label: 'Անվանում', render: (v) => (v.hy && v.hy.name) || (v.en && v.en.name) },
        { key: 'price_amd', label: 'Գին', render: fmt.amd }, { key: 'free_from_amd', label: 'Անվճար՝ սկսած', render: fmt.amd }, { key: 'is_active', label: 'Ակտիվ', render: fmt.bool }]} />
      <h3 className={s.sub} style={{ marginTop: 32 }}>Gift wrapping</h3>
      <DataTable rows={data.giftWrapOptions} columns={[{ key: 'key', label: 'Key' }, { key: 'theme', label: 'Theme' }, { key: 'price_amd', label: 'Գին', render: fmt.amd }, { key: 'is_active', label: 'Ակտիվ', render: fmt.bool }]} />
      {edit && <EntityModal open title={edit.key} onClose={() => { setEdit(null); refetch(); }} initial={edit}
        fields={[{ name: 'price_amd', label: 'Գին (֏)', type: 'amd' }, { name: 'free_from_amd', label: 'Անվճար՝ սկսած (֏)', type: 'amd' }, { name: 'is_active', label: 'Active', type: 'toggle' },
          { name: 'tr.hy.name', label: 'Անվանում (HY)' }, { name: 'tr.en.name', label: 'Name (EN)' }, { name: 'tr.hy.info', label: 'Տեղեկություն (HY)', nullable: true }, { name: 'tr.en.info', label: 'Info (EN)', nullable: true }]}
        save={(b) => adminApi.patch(`/settings/delivery/${edit.id}`, b)} />}
    </>
  );
}

export { Input };

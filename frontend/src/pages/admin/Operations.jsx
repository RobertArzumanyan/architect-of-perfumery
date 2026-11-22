/** A0 Bookings calendar, A1 Booking management (+ lab requests), 98 Scent Passports. */
import { useEffect, useState } from 'react';
import s from './admin.module.css';
import { AdminHead, ListTools, ListBody, useAdminList, ResourcePage, DataTable, fmt } from './kit';
import { Button, Select, Alert, LoadingState, ErrorState, Modal, Pagination, StatusBadge } from '../../components/ui';
import { BOOKING_STATUSES, BOOKING_TONE } from '../booking/status';
import { useApi, invalidate } from '../../hooks/useApi';
import { adminApi } from '../../services/endpoints';
import { formatTime, formatDate, formatMonth } from '../../utils/format';

const monthOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const yerevanDay = (iso) => new Date(new Date(iso).toLocaleString('en-US', { timeZone: 'Asia/Yerevan' })).toISOString().slice(0, 10);

export function BookingsCalendar() {
  const [month, setMonth] = useState(() => monthOf(new Date()));
  const { data, error, refetch } = useApi(`admin:calendar:${month}`, () => adminApi.get('/bookings/calendar', { month }), { staleMs: 0 });
  const [err, setErr] = useState(null);
  const shift = (k) => { const [y, m] = month.split('-').map(Number); setMonth(monthOf(new Date(y, m - 1 + k, 1))); };
  const toggleBlock = async (slot) => {
    setErr(null);
    try { await adminApi.patch(`/booking/slots/${slot.id}`, { isBlocked: !slot.is_blocked }); refetch(); } catch (e) { setErr(e.message); }
  };
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  const [y, m] = month.split('-').map(Number);
  const byDay = {};
  ((data && data.slots) || []).forEach((sl) => { (byDay[yerevanDay(sl.starts_at)] ||= []).push(sl); });
  return (
    <>
      <AdminHead title="Bookings Calendar">
        <Button variant="secondary" onClick={() => shift(-1)}>‹</Button><span style={{ alignSelf: 'center', minWidth: 140, textAlign: 'center' }}>{formatMonth(y, m, 'hy')}</span><Button variant="secondary" onClick={() => shift(1)}>›</Button>
      </AdminHead>
      {err && <Alert>{err}</Alert>}
      {!data ? <LoadingState /> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
          {Object.entries(byDay).map(([day, slots]) => (
            <div key={day} className={s.panel}>
              <h2>{formatDate(`${day}T12:00:00+04:00`)}</h2>
              <ul style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                {slots.map((sl) => (
                  <li key={sl.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, opacity: sl.is_blocked ? 0.5 : 1 }}>
                    <span>{formatTime(sl.starts_at)} · {sl.booked}/{sl.capacity}{sl.bookings.length ? ` · ${sl.bookings.map((b) => b.name).join(', ')}` : ''}</span>
                    <button type="button" style={{ fontSize: 12, textDecoration: 'underline' }} onClick={() => toggleBlock(sl)}>{sl.is_blocked ? 'Unblock' : 'Block'}</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

const BSTATUS = { pending: 'Սպասում է', held: 'Պահված', confirmed: 'Հաստատված', completed: 'Կայացած', cancelled: 'Չեղարկված', no_show: 'Չներկայացավ', expired: 'Ժամկետանց' };
const ACTION = { confirmed: 'Հաստատել', cancelled: 'Չեղարկել', completed: 'Կայացած', no_show: 'Չներկայացավ' };
const ACTION_VARIANT = { confirmed: 'primary', completed: 'secondary', no_show: 'secondary', cancelled: 'secondary' };
const bstatus = (v) => <StatusBadge tone={BOOKING_TONE[v]}>{BSTATUS[v] || v}</StatusBadge>;
const dt = (v) => (v ? `${formatDate(v)} ${formatTime(v)}` : '—');
/** Quick transitions available from the list without opening the booking. */
const QUICK = { pending: ['confirmed', 'cancelled'], held: ['confirmed', 'cancelled'], confirmed: ['completed', 'cancelled'] };

/** A1 detail: everything about one booking, its history and the allowed status changes. Opening it marks it as seen. */
function BookingDetail({ id, onClose, onChanged }) {
  const { data: b, error, refetch } = useApi(`admin:booking:${id}`, () => adminApi.get(`/bookings/${id}`), { staleMs: 0 });
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [asking, setAsking] = useState(null);
  const run = async (status) => {
    setBusy(status); setErr(null);
    try { await adminApi.patch(`/bookings/${id}`, { status }); setAsking(null); invalidate(`admin:booking:${id}`); onChanged(); }
    catch (e) { setErr(e.message); refetch(); } finally { setBusy(null); }
  };
  return (
    <Modal open onClose={onClose}>
      <div className={s.modalBody} data-testid="booking-detail">
        {error && <ErrorState error={error} onRetry={refetch} />}
        {!b && !error && <LoadingState />}
        {b && (
          <>
            <div className={s.detailHead}>
              <div><small className={s.detailRef}>{b.ref}</small><h2>{b.first_name} {b.last_name}</h2></div>
              {bstatus(b.status)}
            </div>
            <dl className={s.detailList}>
              <div><dt>Այց</dt><dd>{formatDate(b.starts_at)} · {formatTime(b.starts_at)}–{formatTime(b.ends_at)}</dd></div>
              <div><dt>Ծառայություն</dt><dd>{b.service_name}</dd></div>
              <div><dt>Մասնակիցներ</dt><dd>{b.participants} <span className={s.muted}>(ժամին՝ {b.booked}/{b.capacity})</span></dd></div>
              <div><dt>Հեռախոս</dt><dd><a href={`tel:${b.phone.replace(/[^\d+]/g, '')}`}>{b.phone}</a></dd></div>
              <div><dt>Էլ. հասցե</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd></div>
              <div><dt>Մեկնաբանություն</dt><dd>{b.notes || '—'}</dd></div>
              <div><dt>Ստեղծվել է</dt><dd>{dt(b.created_at)}</dd></div>
              <div><dt>Կարգավիճակը փոխվել է</dt><dd>{dt(b.status_changed_at)}</dd></div>
              <div><dt>Լեզու</dt><dd>{b.locale}</dd></div>
            </dl>
            {b.history.length > 0 && (
              <div className={s.history}>
                <h3>Պատմություն</h3>
                <ul>{b.history.map((h, i) => <li key={i}>{dt(h.created_at)} · {h.actor_name || '—'}: {BSTATUS[h.diff && h.diff.from] || h.diff?.from} → {BSTATUS[h.diff && h.diff.to] || h.diff?.to}</li>)}</ul>
              </div>
            )}
            {err && <Alert>{err}</Alert>}
            {asking ? (
              <div className={s.confirmBar}>
                <span>Չեղարկե՞լ ամրագրումը։ Տեղերը կազատվեն։</span>
                <Button variant="secondary" onClick={() => setAsking(null)} disabled={!!busy}>Ոչ</Button>
                <Button onClick={() => run('cancelled')} loading={busy === 'cancelled'}>Այո, չեղարկել</Button>
              </div>
            ) : (
              <div className={`${s.modalFoot} ${s.detailFoot}`}>
                <Button variant="secondary" onClick={onClose}>Փակել</Button>
                {b.transitions.map((st) => (
                  <Button key={st} variant={ACTION_VARIANT[st]} loading={busy === st} disabled={!!busy}
                    onClick={() => (st === 'cancelled' ? setAsking(st) : run(st))}>{ACTION[st]}</Button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export function BookingManagement() {
  const [f, setF] = useState({ page: 1, q: '', status: '', date_from: '', date_to: '', only_new: false, sort: 'created' });
  const [qInput, setQInput] = useState('');
  const [open, setOpen] = useState(null);
  const [busyRow, setBusyRow] = useState(null);
  const [msg, setMsg] = useState(null);
  const params = { page: f.page, page_size: 20, sort: f.sort, ...(f.q ? { q: f.q } : {}), ...(f.status ? { status: f.status } : {}),
    ...(f.date_from ? { date_from: f.date_from } : {}), ...(f.date_to ? { date_to: f.date_to } : {}), ...(f.only_new ? { only_new: 1 } : {}) };
  const list = useApi(`admin:bookings:${JSON.stringify(params)}`, () => adminApi.get('/bookings', params), { staleMs: 0, refetchOnFocus: true });
  const { data: sum } = useApi('admin:bookings-summary', () => adminApi.get('/bookings/summary'), { staleMs: 0 });
  const labs = useAdminList('/lab-requests');
  const set = (p) => setF((x) => ({ ...x, page: 1, ...p }));
  const changed = () => { invalidate('admin:bookings'); };
  // New bookings appear without a manual refresh (same 30 s cadence as the sidebar badge).
  useEffect(() => { const id = setInterval(() => { list.refetch().catch(() => {}); }, 30_000); return () => clearInterval(id); }, [list.refetch]); // eslint-disable-line react-hooks/exhaustive-deps
  const quick = async (row, status) => {
    if (status === 'cancelled') { setOpen(row.id); return; } // cancellation always goes through the detail confirmation
    setBusyRow(`${row.id}:${status}`); setMsg(null);
    try { await adminApi.patch(`/bookings/${row.id}`, { status }); setMsg({ tone: 'info', text: `${row.ref} — ${BSTATUS[status]}` }); changed(); }
    catch (e) { setMsg({ tone: 'error', text: `${row.ref}: ${e.message}` }); changed(); } finally { setBusyRow(null); }
  };
  const markSeen = async () => { try { await adminApi.post('/bookings/seen'); changed(); } catch (e) { setMsg({ tone: 'error', text: e.message }); } };
  const setLab = async (id, status) => { await adminApi.patch(`/lab-requests/${id}`, { status }); invalidate('admin:'); };
  const items = list.data ? list.data.items : [];
  const filtered = f.q || f.status || f.date_from || f.date_to || f.only_new;
  return (
    <>
      <AdminHead title="Booking management">
        {sum && sum.new > 0 && <Button variant="secondary" onClick={markSeen}>Նշել բոլորը որպես դիտված</Button>}
      </AdminHead>
      <div className={s.kpis} style={{ marginBottom: 20 }}>
        <button type="button" className={s.kpi} data-active={f.status === 'pending'} onClick={() => set({ status: f.status === 'pending' ? '' : 'pending', only_new: false })}>
          <span>Սպասում են հաստատման</span><strong data-testid="kpi-pending">{sum ? sum.pending : '…'}</strong></button>
        <button type="button" className={s.kpi} data-active={f.only_new} onClick={() => set({ only_new: !f.only_new, status: '' })}>
          <span>Նոր (չդիտված)</span><strong data-testid="kpi-new">{sum ? sum.new : '…'}</strong></button>
        <div className={s.kpi}><span>Այսօրվա այցեր</span><strong>{sum ? sum.today : '…'}</strong></div>
        <div className={s.kpi}><span>Վերջին հայտը</span><strong style={{ fontSize: 16 }}>{sum && sum.latest ? `${sum.latest.ref}` : '—'}</strong>
          {sum && sum.latest && <small style={{ color: 'var(--c-muted)' }}>{dt(sum.latest.created_at)}</small>}</div>
      </div>
      <form className={s.tools} onSubmit={(e) => { e.preventDefault(); set({ q: qInput.trim() }); }}>
        <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Անուն, հեռախոս, էլ. հասցե, հղում" aria-label="Որոնում" style={{ minWidth: 260 }} />
        <select value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="Կարգավիճակ">
          <option value="">Բոլոր կարգավիճակները</option>{BOOKING_STATUSES.map((st) => <option key={st} value={st}>{BSTATUS[st]}</option>)}
        </select>
        <label className={s.toolLabel}>Այցը՝ սկսած <input type="date" value={f.date_from} onChange={(e) => set({ date_from: e.target.value })} /></label>
        <label className={s.toolLabel}>մինչև <input type="date" value={f.date_to} min={f.date_from || undefined} onChange={(e) => set({ date_to: e.target.value })} /></label>
        <select value={f.sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Դասավորել">
          <option value="created">Նորերը վերևում</option><option value="visit_asc">Ըստ այցի (մոտակաները)</option><option value="visit">Ըստ այցի (ուշերը)</option>
        </select>
        <Button size="sm" type="submit">Որոնել</Button>
        {filtered && <button type="button" className={s.clearBtn} onClick={() => { setQInput(''); setF({ page: 1, q: '', status: '', date_from: '', date_to: '', only_new: false, sort: f.sort }); }}>Մաքրել</button>}
      </form>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {list.error && <ErrorState error={list.error} onRetry={list.refetch} />}
      {!list.data && !list.error && <LoadingState />}
      {list.data && (
        <>
          <DataTable rows={items} onRowClick={(r) => setOpen(r.id)} empty={filtered ? 'Այս ֆիլտրերով ամրագրումներ չկան' : 'Ամրագրումներ դեռ չկան'} columns={[
            { key: 'is_new', label: '', render: (v) => (v ? <span className={s.newDot} title="Նոր">Նոր</span> : null) },
            { key: 'ref', label: 'Հղում', render: (v) => <strong style={{ fontWeight: 500 }}>{v}</strong> },
            { key: 'first_name', label: 'Անուն', render: (v, r) => `${v} ${r.last_name}` },
            { key: 'phone', label: 'Հեռախոս' },
            { key: 'starts_at', label: 'Այցի օր և ժամ', render: (v) => dt(v) },
            { key: 'participants', label: 'Մասն.' },
            { key: 'status', label: 'Կարգավիճակ', render: bstatus },
            { key: 'created_at', label: 'Ստեղծվել է', render: dt },
            { key: 'id', label: '', render: (v, r) => (
              <span className={s.rowActions} onClick={(e) => e.stopPropagation()}>
                {(QUICK[r.status] || []).map((st) => (
                  <button key={st} type="button" data-kind={st} disabled={!!busyRow} onClick={() => quick(r, st)}>{busyRow === `${r.id}:${st}` ? '…' : ACTION[st]}</button>
                ))}
              </span>
            ) },
          ]} />
          {list.data.totalPages > 1 && <Pagination page={f.page} totalPages={list.data.totalPages} onChange={(page) => setF((x) => ({ ...x, page }))} />}
          <p className={s.muted} style={{ marginTop: 10, fontSize: 12 }}>Ընդամենը՝ {list.data.total}</p>
        </>
      )}
      {open && <BookingDetail id={open} onClose={() => { setOpen(null); changed(); }} onChanged={changed} />}
      <h3 className={s.sub} style={{ marginTop: 40 }}>Լաբորատորիայի հայտեր</h3>
      <ListBody list={labs} columns={[
        { key: 'first_name', label: 'Անուն', render: (v, r) => `${v} ${r.last_name}` }, { key: 'phone', label: 'Հեռախոս' }, { key: 'email', label: 'Էլ. հասցե' },
        { key: 'preferred_date', label: 'Ցանկալի օր', render: fmt.date }, { key: 'participants', label: 'Մասնակիցներ' },
        { key: 'status', label: 'Կարգավիճակ', render: (v, r) => <Select value={v} onChange={(e) => setLab(r.id, e.target.value)} aria-label="Status" options={['new', 'contacted', 'scheduled', 'closed'].map((x) => ({ value: x, label: x }))} /> },
      ]} />
    </>
  );
}

export const ScentPassports = () => (
  <ResourcePage title="Scent Passports" path="/scent-passports" createLabel="Նոր անձնագիր" canEdit={false}
    columns={[{ key: 'passport_number', label: '№' }, { key: 'email', label: 'Հաճախորդ', render: (v, r) => v || `${r.first_name || ''} ${r.last_name || ''}` },
      { key: 'scent_signature', label: 'Բույրի ստորագրություն' }, { key: 'registered_at', label: 'Գրանցում', render: fmt.date }]}
    fields={[{ name: 'userId', label: 'Customer ID', type: 'number' }, { name: 'scentSignature', label: 'Բույրի ստորագրություն', full: true }]} />
);

export { DataTable };

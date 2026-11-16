/** A0 Bookings calendar, A1 Booking management (+ lab requests), 98 Scent Passports. */
import { useState } from 'react';
import s from './admin.module.css';
import { AdminHead, ListTools, ListBody, useAdminList, ResourcePage, DataTable, fmt } from './kit';
import { Button, Select, Alert, LoadingState, ErrorState } from '../../components/ui';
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

function BookingStatus({ row }) {
  const [v, setV] = useState('');
  const save = async (status) => { setV(status); await adminApi.patch(`/bookings/${row.id}`, { status }); invalidate('admin:'); };
  if (!['confirmed', 'held'].includes(row.status)) return fmt.status(row.status);
  return <Select value={v} onChange={(e) => save(e.target.value)} aria-label="Status" options={[{ value: '', label: row.status }, { value: 'completed', label: 'completed' }, { value: 'no_show', label: 'no_show' }, { value: 'cancelled', label: 'cancelled' }]} />;
}

export function BookingManagement() {
  const list = useAdminList('/bookings');
  const labs = useAdminList('/lab-requests');
  const setLab = async (id, status) => { await adminApi.patch(`/lab-requests/${id}`, { status }); invalidate('admin:'); };
  return (
    <>
      <AdminHead title="Booking management" />
      <ListTools list={list} statuses={['held', 'confirmed', 'completed', 'no_show', 'cancelled']} />
      <ListBody list={list} columns={[
        { key: 'ref', label: 'Հղում' }, { key: 'first_name', label: 'Անուն', render: (v, r) => `${v} ${r.last_name}` }, { key: 'phone', label: 'Հեռախոս' },
        { key: 'starts_at', label: 'Ամսաթիվ', render: (v) => `${formatDate(v)} ${formatTime(v)}` }, { key: 'participants', label: 'Մասնակիցներ' },
        { key: 'status', label: 'Կարգավիճակ', render: (v, r) => <BookingStatus row={r} /> },
      ]} />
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

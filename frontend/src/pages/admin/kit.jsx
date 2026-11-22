/**
 * Admin building blocks: page head, data table, paged/searchable list hook and a generic entity editor
 * (B0 Modal-Edit) driven by a field list. Translated fields use "tr.<locale>.<field>" names and map onto
 * the API's { translations: { en: {…}, hy: {…} } } contract.
 */
import { useState } from 'react';
import s from './admin.module.css';
import { Button, Input, Select, Checkbox, Modal, Alert, LoadingState, ErrorState, Pagination, StatusBadge } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { adminApi } from '../../services/endpoints';
import { formatAmd, formatDate } from '../../utils/format';

export const fmt = {
  amd: (v) => (v == null ? '—' : formatAmd(Number(v))),
  date: (v) => (v ? formatDate(v) : '—'),
  bool: (v) => (v ? '✓' : '—'),
  status: (v) => (v ? <StatusBadge status={v} /> : '—'),
};

export function AdminHead({ title, children }) {
  return <div className={s.head}><h1 className={s.title}>{title}</h1>{children && <div>{children}</div>}</div>;
}

export function DataTable({ columns, rows, onRowClick, empty = 'Տվյալներ չկան' }) {
  if (!rows.length) return <div className={s.empty}>{empty}</div>;
  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead><tr>{columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.id ?? r.key ?? r.order_number ?? i} data-click={!!onRowClick} onClick={onRowClick ? () => onRowClick(r) : undefined}>
            {columns.map((c) => <td key={c.key}>{c.render ? c.render(r[c.key], r) : (r[c.key] ?? '—')}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Paged list with search / status filter kept in component state. */
export function useAdminList(path, { extra = {} } = {}) {
  const [query, setQuery] = useState({ page: 1, q: '', status: '' });
  const params = { page: query.page, page_size: 20, ...(query.q ? { q: query.q } : {}), ...(query.status ? { status: query.status } : {}), ...extra };
  const res = useApi(`admin:${path}:${JSON.stringify(params)}`, () => adminApi.get(path, params));
  return { ...res, query, setQuery: (p) => setQuery((x) => ({ ...x, page: 1, ...p })) };
}

export function ListTools({ list, statuses, placeholder = 'Որոնում' }) {
  const [q, setQ] = useState(list.query.q);
  return (
    <form className={s.tools} onSubmit={(e) => { e.preventDefault(); list.setQuery({ q }); }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      {statuses && (
        <select value={list.query.status} onChange={(e) => list.setQuery({ status: e.target.value })} aria-label="Status">
          <option value="">All</option>{statuses.map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
      )}
    </form>
  );
}

export function ListBody({ list, columns, onRowClick }) {
  if (list.error) return <ErrorState error={list.error} onRetry={list.refetch} />;
  if (!list.data) return <LoadingState />;
  const items = list.data.items || list.data;
  return (
    <>
      <DataTable columns={columns} rows={items} onRowClick={onRowClick} />
      {list.data.totalPages > 1 && <Pagination page={list.query.page} totalPages={list.data.totalPages} onChange={(page) => list.setQuery({ page })} />}
    </>
  );
}

const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
function set(obj, path, value) {
  const keys = path.split('.'); const out = { ...obj }; let cur = out;
  keys.slice(0, -1).forEach((k) => { cur[k] = { ...(cur[k] || {}) }; cur = cur[k]; });
  cur[keys[keys.length - 1]] = value; return out;
}
const toBody = (values, fields) => fields.reduce((b, f) => {
  let v = get(values, f.name);
  if (f.type === 'number' || f.type === 'amd') v = v === '' || v == null ? null : Number(v);
  if (f.type === 'text' && v === '' && f.nullable) v = null;
  if (f.readOnly || (v === undefined)) return b;
  return set(b, f.name.replace(/^tr\./, 'translations.'), v);
}, {});

/** B0 Modal-Edit: create or edit an entity. `fields`: [{ name, label, type, options, full, nullable, readOnly }]. */
export function EntityModal({ open, onClose, title, fields, initial, save, invalidateKey }) {
  const [values, setValues] = useState(initial || {});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await save(toBody(values, fields)); invalidate(invalidateKey || 'admin:'); onClose(); }
    catch (err) { setError(err.details ? `${err.message}: ${err.details.map((d) => d.path).join(', ')}` : err.message); }
    finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose}>
      <form className={s.modalBody} onSubmit={submit}>
        <h2>{title}</h2>
        <div className={s.formGrid}>
          {fields.map((f) => {
            const key = f.name.replace(/^tr\./, 'translations.');
            const v = get(values, key);
            const onChange = (val) => setValues((x) => set(x, key, val));
            const cls = f.full ? s.full : undefined;
            if (f.type === 'toggle') return <div key={f.name} className={cls}><Checkbox type="toggle" label={f.label} checked={!!v} onChange={onChange} disabled={f.readOnly} /></div>;
            if (f.type === 'select') return <Select key={f.name} className={cls} label={f.label} value={v ?? ''} onChange={(e) => onChange(e.target.value)} options={[{ value: '', label: '—' }, ...f.options]} disabled={f.readOnly} />;
            return <Input key={f.name} className={cls} label={f.label} value={v ?? ''} onChange={(e) => onChange(e.target.value)} multiline={f.type === 'textarea'} rows={f.type === 'textarea' ? 4 : undefined}
              type={f.type === 'number' || f.type === 'amd' ? 'number' : f.type === 'date' ? 'date' : f.type === 'datetime' ? 'datetime-local' : 'text'} readOnly={f.readOnly} placeholder="" />;
          })}
        </div>
        {error && <Alert>{error}</Alert>}
        <div className={s.modalFoot}><Button variant="secondary" onClick={onClose}>Չեղարկել</Button><Button type="submit" loading={busy}>Պահպանել</Button></div>
      </form>
    </Modal>
  );
}

/** Loads an entity by id for the editor (translations included). */
export function useEntity(path, id) {
  return useApi(id ? `admin:entity:${path}/${id}` : null, () => adminApi.get(`${path}/${id}`), { staleMs: 0 });
}

/** A complete list + create/edit screen for one resource. */
export function ResourcePage({ title, path, columns, fields, createLabel, statuses, canCreate = true, canEdit = true, detailPath }) {
  const list = useAdminList(path);
  const [editing, setEditing] = useState(null); // null | 'new' | id
  const entity = useEntity(detailPath || path, editing && editing !== 'new' ? editing : null);
  const initial = editing === 'new' ? {} : entity.data;
  return (
    <>
      <AdminHead title={title}>{canCreate && fields && <Button onClick={() => setEditing('new')}>{createLabel}</Button>}</AdminHead>
      <ListTools list={list} statuses={statuses} />
      {/* always edit the current server version: drop any cached copy before opening (another admin — web or desktop — may have changed it) */}
      <ListBody list={list} columns={columns} onRowClick={canEdit && fields ? (r) => { invalidate(`admin:entity:${detailPath || path}/${r.id}`); setEditing(r.id); } : undefined} />
      {editing && (editing === 'new' || initial) && (
        <EntityModal key={editing} open title={editing === 'new' ? createLabel : title} fields={fields} initial={initial}
          onClose={() => setEditing(null)}
          save={(b) => (editing === 'new' ? adminApi.post(path, b) : adminApi.patch(`${detailPath || path}/${editing}`, b))} />
      )}
    </>
  );
}

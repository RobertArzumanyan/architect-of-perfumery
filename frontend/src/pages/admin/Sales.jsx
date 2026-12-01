/** 92 Orders, 97 Customers, 99 Gift Cards, A2 Discounts / Promo (promo codes + Buy-N-get-M campaigns with eligible perfumes). */
import { useState } from 'react';
import s from './admin.module.css';
import { AdminHead, ListTools, ListBody, useAdminList, ResourcePage, EntityModal, DataTable, fmt } from './kit';
import { Button, Modal, Alert, Select, Input, Checkbox, LoadingState } from '../../components/ui';
import { useApi, invalidate } from '../../hooks/useApi';
import { adminApi } from '../../services/endpoints';
import { formatAmd, formatDate } from '../../utils/format';

function OrderModal({ id, onClose }) {
  const { data, refetch } = useApi(`admin:order:${id}`, () => adminApi.get(`/orders/${id}`), { staleMs: 0 });
  const [to, setTo] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const change = async () => {
    setError(null);
    try { await adminApi.patch(`/orders/${id}/status`, { status: to, comment: comment || undefined }); setTo(''); refetch(); invalidate('admin:'); } catch (e) { setError(e.message); }
  };
  return (
    <Modal open onClose={onClose} wide>
      <div className={s.modalBody}>
        {!data ? <LoadingState /> : (
          <>
            <h2>{data.order.order_number} · {fmt.status(data.order.status)}</h2>
            <p className="muted">{formatDate(data.order.created_at)} · {data.order.email} · {data.order.payment_method} / {data.order.payment_status}</p>
            <DataTable rows={data.items} columns={[{ key: 'name_snapshot', label: 'Ապրանք' }, { key: 'volume_ml', label: 'մլ' }, { key: 'quantity', label: 'Քանակ' }, { key: 'is_promo_gift', label: '5+1', render: fmt.bool }, { key: 'line_total_amd', label: 'Գումար', render: fmt.amd }]} />
            <p style={{ textAlign: 'right' }}>Ընդամենը՝ {formatAmd(Number(data.order.total_amd))}</p>
            {data.payments.length > 0 && <DataTable rows={data.payments} columns={[{ key: 'provider', label: 'Provider' }, { key: 'status', label: 'Status' }, { key: 'amount_amd', label: 'Amount', render: fmt.amd }, { key: 'card_last4', label: 'Card' }, { key: 'created_at', label: 'Date', render: fmt.date }]} />}
            {data.allowedTransitions.length > 0 && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Select label="Նոր կարգավիճակ" value={to} onChange={(e) => setTo(e.target.value)} options={[{ value: '', label: '—' }, ...data.allowedTransitions.map((x) => ({ value: x, label: x }))]} />
                <Input label="Մեկնաբանություն" value={comment} onChange={(e) => setComment(e.target.value)} />
                <Button disabled={!to} onClick={change}>Պահպանել</Button>
              </div>
            )}
            {error && <Alert>{error}</Alert>}
          </>
        )}
      </div>
    </Modal>
  );
}

export function Orders() {
  const list = useAdminList('/orders');
  const [open, setOpen] = useState(null);
  const exportCsv = () => {
    const rows = (list.data && list.data.items) || [];
    const csv = ['number,customer,total_amd,status,created_at', ...rows.map((r) => [r.order_number, `"${String(r.customer || r.email || '').replace(/"/g, '""')}"`, r.total_amd, r.status, r.created_at].join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'orders.csv'; a.click();
  };
  return (
    <>
      <AdminHead title="Orders"><Button variant="secondary" onClick={exportCsv}>Արտահանել</Button></AdminHead>
      <ListTools list={list} statuses={['pending_payment', 'received', 'confirmed', 'shipped', 'delivered', 'cancelled', 'refunded', 'needs_attention', 'expired']} />
      <ListBody list={list} onRowClick={(r) => setOpen(r.id)} columns={[
        { key: 'order_number', label: 'Պատվեր' }, { key: 'customer', label: 'Հաճախորդ', render: (v, r) => v || r.email },
        { key: 'created_at', label: 'Ամսաթիվ', render: fmt.date }, { key: 'total_amd', label: 'Գումար', render: fmt.amd },
        { key: 'payment_status', label: 'Վճարում' }, { key: 'status', label: 'Կարգավիճակ', render: fmt.status },
      ]} />
      {open && <OrderModal id={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export const Customers = () => (
  <ResourcePage title="Customers" path="/customers" canCreate={false}
    columns={[{ key: 'first_name', label: 'Անուն', render: (v, r) => `${v || ''} ${r.last_name || ''}` }, { key: 'email', label: 'Էլ. հասցե' }, { key: 'phone', label: 'Հեռախոս' },
      { key: 'orders', label: 'Պատվերներ' }, { key: 'spent', label: 'Ծախսել է', render: fmt.amd }, { key: 'is_active', label: 'Ակտիվ', render: fmt.bool }, { key: 'created_at', label: 'Գրանցում', render: fmt.date }]}
    fields={[{ name: 'is_active', label: 'Active', type: 'toggle' }]} />
);

export const GiftCards = () => (
  <ResourcePage title="Gift Cards" path="/gift-cards" createLabel="Նոր քարտ" canEdit={false} statuses={['active', 'used', 'expired', 'void']}
    columns={[{ key: 'code_last4', label: 'Կոդ', render: (v) => `···· ${v}` }, { key: 'initial_amd', label: 'Արժեք', render: fmt.amd }, { key: 'balance_amd', label: 'Մնացորդ', render: fmt.amd },
      { key: 'status', label: 'Կարգավիճակ', render: fmt.status }, { key: 'issued_manually', label: 'Ձեռքով', render: fmt.bool }, { key: 'created_at', label: 'Ամսաթիվ', render: fmt.date }]}
    fields={[{ name: 'amount', label: 'Գումար (֏)', type: 'amd' }, { name: 'recipientName', label: 'Ստացողի անուն' }, { name: 'recipientEmail', label: 'Ստացողի էլ. հասցե' }, { name: 'message', label: 'Հաղորդագրություն', type: 'textarea', full: true }]} />
);

const iso = (v) => (v ? new Date(v).toISOString() : null);
const local = (v) => (v ? new Date(v).toISOString().slice(0, 16) : '');

/** Eligible perfumes for a campaign (Phase 1 decision 1: the administrator selects them). */
function EligibilityModal({ promo, onClose }) {
  const { data: products } = useApi('admin:products:all', () => adminApi.get('/products', { page_size: 100 }));
  const { data: detail } = useApi(`admin:promotion:${promo.id}`, () => adminApi.get(`/promotions/${promo.id}`), { staleMs: 0 });
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState(null);
  const current = picked || new Set(((detail && detail.eligibility.products) || []).filter((p) => !p.variantId).map((p) => p.productId));
  const toggle = (id) => { const n = new Set(current); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const save = async () => {
    setError(null);
    try { await adminApi.put(`/promotions/${promo.id}/eligibility`, { ...detail.eligibility, products: [...current].map((productId) => ({ productId })) }); invalidate('admin:'); onClose(); } catch (e) { setError(e.message); }
  };
  return (
    <Modal open onClose={onClose}>
      <div className={s.modalBody}>
        <h2>{promo.name} — eligible perfumes</h2>
        {!products || !detail ? <LoadingState /> : (
          <div style={{ maxHeight: 420, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
            {products.items.map((p) => <Checkbox key={p.id} label={`${p.name} (${p.slug})${p.is_placeholder ? ' · placeholder' : ''}`} checked={current.has(p.id)} onChange={() => toggle(p.id)} />)}
          </div>
        )}
        {error && <Alert>{error}</Alert>}
        <div className={s.modalFoot}><Button variant="secondary" onClick={onClose}>Չեղարկել</Button><Button onClick={save} disabled={!detail}>Պահպանել</Button></div>
      </div>
    </Modal>
  );
}

const PROMO_FIELDS = [
  { name: 'name', label: 'Անվանում', full: true }, { name: 'starts_at', label: 'Սկիզբ', type: 'datetime' }, { name: 'ends_at', label: 'Ավարտ', type: 'datetime' },
  { name: 'buy_qty', label: 'Գնել (N)', type: 'number' }, { name: 'get_qty', label: 'Նվեր (M)', type: 'number' },
  { name: 'gift_selection_rule', label: 'Նվերի կանոն', type: 'select', options: [['cheapest_in_group', 'Cheapest in group'], ['cheapest_in_cart', 'Cheapest in cart'], ['designated', 'Designated']].map(([value, label]) => ({ value, label })) },
  { name: 'out_of_stock_behaviour', label: 'Out of stock', type: 'select', options: [{ value: 'no_gift', label: 'No gift' }, { value: 'substitute', label: 'Substitute' }] },
  { name: 'max_free_per_order', label: 'Max free / order', type: 'number' }, { name: 'repeatable', label: 'Repeatable', type: 'toggle' },
  { name: 'stack_with_promo_codes', label: 'Stack with promo codes', type: 'toggle' }, { name: 'is_enabled', label: 'Enabled', type: 'toggle' },
  { name: 'tr.hy.title', label: 'Վերնագիր (HY)' }, { name: 'tr.ru.title', label: 'Заголовок (RU)' }, { name: 'tr.en.title', label: 'Title (EN)' },
  { name: 'tr.hy.banner_text_locked', label: 'Banner — locked (HY)' }, { name: 'tr.ru.banner_text_locked', label: 'Banner — locked (RU)' }, { name: 'tr.en.banner_text_locked', label: 'Banner — locked (EN)' },
  { name: 'tr.hy.banner_text_unlocked', label: 'Banner — unlocked (HY)' }, { name: 'tr.ru.banner_text_unlocked', label: 'Banner — unlocked (RU)' }, { name: 'tr.en.banner_text_unlocked', label: 'Banner — unlocked (EN)' },
  { name: 'tr.hy.terms_text', label: 'Պայմաններ (HY)', type: 'textarea', full: true }, { name: 'tr.ru.terms_text', label: 'Условия (RU)', type: 'textarea', full: true }, { name: 'tr.en.terms_text', label: 'Terms (EN)', type: 'textarea', full: true },
];

function Promotions() {
  const list = useAdminList('/promotions');
  const [edit, setEdit] = useState(null);
  const [elig, setElig] = useState(null);
  const { data: detail } = useApi(edit && edit !== 'new' ? `admin:promotion:${edit}` : null, () => adminApi.get(`/promotions/${edit}`), { staleMs: 0 });
  const init = edit === 'new' ? { buy_qty: 5, get_qty: 1, repeatable: true, gift_selection_rule: 'cheapest_in_group', out_of_stock_behaviour: 'no_gift' } : detail && { ...detail, starts_at: local(detail.starts_at), ends_at: local(detail.ends_at) };
  return (
    <>
      <AdminHead title="Promotional campaigns (Buy N get M)"><Button onClick={() => setEdit('new')}>Նոր արշավ</Button></AdminHead>
      <ListBody list={list} onRowClick={(r) => setEdit(r.id)} columns={[
        { key: 'name', label: 'Անվանում' }, { key: 'buy_qty', label: 'N+M', render: (v, r) => `${v}+${r.get_qty}` },
        { key: 'starts_at', label: 'Սկիզբ', render: fmt.date }, { key: 'ends_at', label: 'Ավարտ', render: fmt.date },
        { key: 'is_enabled', label: 'Enabled', render: fmt.bool }, { key: 'is_running', label: 'Running', render: fmt.bool }, { key: 'orders_with_gifts', label: 'Orders w/ gift' },
        { key: 'id', label: '', render: (v, r) => <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); setElig(r); }}>Eligible perfumes</Button> },
      ]} />
      {edit && init && (
        <EntityModal key={edit} open title={edit === 'new' ? 'Նոր արշավ' : 'Արշավ'} fields={PROMO_FIELDS} initial={init} onClose={() => setEdit(null)}
          save={(b) => { const body = { ...b, starts_at: iso(b.starts_at), ends_at: iso(b.ends_at) }; return edit === 'new' ? adminApi.post('/promotions', body) : adminApi.patch(`/promotions/${edit}`, body); }} />
      )}
      {elig && <EligibilityModal promo={elig} onClose={() => setElig(null)} />}
    </>
  );
}

export function Promo() {
  return (
    <>
      <ResourcePage title="Discounts / Promo" path="/promo-codes" createLabel="Նոր կոդ" statuses={['active', 'expired', 'inactive']}
        columns={[{ key: 'code', label: 'Կոդ' }, { key: 'discount_type', label: 'Տեսակ' }, { key: 'value', label: 'Արժեք', render: (v, r) => (r.discount_type === 'percent' ? `${v}%` : formatAmd(Number(v))) },
          { key: 'used_count', label: 'Օգտագործված' }, { key: 'usage_limit', label: 'Սահման' }, { key: 'ends_at', label: 'Ավարտ', render: fmt.date }, { key: 'is_current', label: 'Ակտիվ', render: fmt.bool }]}
        fields={[{ name: 'code', label: 'Կոդ' }, { name: 'discount_type', label: 'Տեսակ', type: 'select', options: [{ value: 'percent', label: '%' }, { value: 'fixed', label: '֏' }] },
          { name: 'value', label: 'Արժեք', type: 'number' }, { name: 'min_order_amd', label: 'Նվազագույն պատվեր (֏)', type: 'amd' },
          { name: 'usage_limit', label: 'Ընդհանուր սահման', type: 'number' }, { name: 'per_user_limit', label: 'Մեկ օգտատիրոջ սահման', type: 'number' },
          { name: 'is_active', label: 'Active', type: 'toggle' }]} />
      <div style={{ marginTop: 48 }}><Promotions /></div>
    </>
  );
}

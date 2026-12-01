/** 93 Products, 94 Collections, 95 Categories, 96 Inventory. */
import { useState } from 'react';
import s from './admin.module.css';
import { ResourcePage, AdminHead, ListTools, ListBody, useAdminList, fmt } from './kit';
import { Button, Input, Select, Modal, Alert } from '../../components/ui';
import { adminApi } from '../../services/endpoints';
import { invalidate } from '../../hooks/useApi';

const trFields = (field, label, type = 'text') => [
  { name: `tr.hy.${field}`, label: `${label} (HY)`, type }, { name: `tr.ru.${field}`, label: `${label} (RU)`, type }, { name: `tr.en.${field}`, label: `${label} (EN)`, type },
];
const opts = (...xs) => xs.map((x) => ({ value: x, label: x }));

export const Products = () => (
  <ResourcePage title="Products" path="/products" createLabel="Նոր ապրանք" statuses={['draft', 'active', 'archived']}
    columns={[
      { key: 'image_url', label: '', render: (v) => (v ? <img src={v} alt="" style={{ width: 32, height: 44, objectFit: 'contain' }} /> : '') },
      { key: 'name', label: 'Անուն' }, { key: 'slug', label: 'Slug' }, { key: 'price_from', label: 'Գին', render: fmt.amd },
      { key: 'available', label: 'Պաշար' }, { key: 'status', label: 'Կարգավիճակ' }, { key: 'is_placeholder', label: 'Placeholder', render: fmt.bool },
    ]}
    fields={[
      { name: 'slug', label: 'Slug' }, { name: 'status', label: 'Status', type: 'select', options: opts('draft', 'active', 'archived') },
      ...trFields('name', 'Անուն'), ...trFields('subtitle', 'Ենթավերնագիր'), ...trFields('card_text', 'Քարտի տող'),
      { name: 'tr.hy.short_description', label: 'Նկարագրություն (HY)', type: 'textarea', full: true }, { name: 'tr.ru.short_description', label: 'Описание (RU)', type: 'textarea', full: true }, { name: 'tr.en.short_description', label: 'Description (EN)', type: 'textarea', full: true },
      { name: 'gender', label: 'Gender', type: 'select', options: opts('women', 'men', 'unisex') },
      { name: 'intensity', label: 'Intensity', type: 'select', options: opts('light', 'medium', 'dense') },
      { name: 'concentration', label: 'Concentration', nullable: true },
      { name: 'longevity_pct', label: 'Longevity %', type: 'number' }, { name: 'intensity_pct', label: 'Intensity %', type: 'number' },
      { name: 'is_new', label: 'New', type: 'toggle' }, { name: 'is_bestseller', label: 'Bestseller', type: 'toggle' },
      { name: 'is_gift_suggestion', label: 'Gift suggestion', type: 'toggle' }, { name: 'is_placeholder', label: 'Placeholder', type: 'toggle' },
    ]} />
);

const simpleTranslated = (title, path, createLabel, extra = []) => () => (
  <ResourcePage title={title} path={path} createLabel={createLabel}
    columns={[{ key: 'name', label: 'Անուն' }, { key: 'slug', label: 'Slug' }, { key: 'is_active', label: 'Ակտիվ', render: fmt.bool }, { key: 'sort', label: 'Sort' }]}
    fields={[{ name: 'slug', label: 'Slug' }, ...trFields('name', 'Անուն'), { name: 'sort', label: 'Sort', type: 'number' }, { name: 'is_active', label: 'Active', type: 'toggle' }, ...extra]} />
);
export const Collections = simpleTranslated('Collections', '/collections', 'Նոր հավաքածու', [{ name: 'is_holiday', label: 'Holiday', type: 'toggle' }]);
export const Categories = simpleTranslated('Categories', '/categories', 'Նոր կատեգորիա');

/** 96 stock update: set on-hand, or adjust by a delta with a reason (audited, inventory_movements). */
function StockModal({ row, onClose }) {
  const [onHand, setOnHand] = useState(String(row.on_hand ?? ''));
  const [threshold, setThreshold] = useState(String(row.low_stock_threshold ?? ''));
  const [reason, setReason] = useState('manual_adjust');
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);
  const save = async () => {
    setError(null);
    try {
      await adminApi.patch(`/inventory/${row.variant_id || row.id}`, { onHand: Number(onHand), lowStockThreshold: threshold === '' ? undefined : Number(threshold), reason, comment: comment || undefined });
      invalidate('admin:'); onClose();
    } catch (e) { setError(e.message); }
  };
  return (
    <Modal open onClose={onClose}>
      <div className={s.modalBody}>
        <h2>{row.name}</h2>
        <Input label="On hand" type="number" value={onHand} onChange={(e) => setOnHand(e.target.value)} />
        <Input label="Low-stock threshold" type="number" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        <Select label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} options={[{ value: 'manual_adjust', label: 'Manual adjustment' }, { value: 'stock_count', label: 'Stock count' }]} />
        <Input label="Comment" value={comment} onChange={(e) => setComment(e.target.value)} />
        {error && <Alert>{error}</Alert>}
        <div className={s.modalFoot}><Button variant="secondary" onClick={onClose}>Չեղարկել</Button><Button onClick={save}>Թարմացնել պաշարը</Button></div>
      </div>
    </Modal>
  );
}

export function Inventory() {
  const list = useAdminList('/inventory');
  const [row, setRow] = useState(null);
  return (
    <>
      <AdminHead title="Inventory / Stock" />
      <ListTools list={list} />
      <ListBody list={list} onRowClick={setRow} columns={[
        { key: 'name', label: 'Ապրանք' }, { key: 'sku', label: 'SKU' }, { key: 'volume_ml', label: 'մլ' },
        { key: 'on_hand', label: 'On hand' }, { key: 'reserved', label: 'Reserved' }, { key: 'available', label: 'Available' },
        { key: 'low_stock_threshold', label: 'Threshold' },
      ]} />
      {row && <StockModal row={row} onClose={() => setRow(null)} />}
    </>
  );
}

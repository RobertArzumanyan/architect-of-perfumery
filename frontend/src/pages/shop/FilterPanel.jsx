/** Shop filters (Figma 12 sidebar and 30 Filter drawer): seven groups, multi-select, price range. */
import { useState } from 'react';
import s from './shop.module.css';
import { Icon } from '../../components/ui';
import { useI18n } from '../../i18n';
import { formatAmd, cx } from '../../utils/format';

function Group({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cx(s.group, !open && s.closed)}>
      <button type="button" className={s.groupHead} aria-expanded={open} onClick={() => setOpen(!open)}>{title}<Icon name="chevronDown" /></button>
      <div className={s.options}>{children}</div>
    </div>
  );
}

function Option({ checked, onChange, label }) {
  return (
    <label className={s.opt}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className={s.tick} aria-hidden="true"><Icon name="checkSmall" /></span>
      {label}
    </label>
  );
}

function PriceRange({ bounds, value, onChange }) {
  const { t } = useI18n();
  const min = Number(bounds.min); const max = Math.max(Number(bounds.max), min + 1);
  const lo = value[0] ?? min; const hi = value[1] ?? max;
  const pct = (v) => ((v - min) / (max - min)) * 100;
  return (
    <>
      <div className={s.range}>
        <span className={s.track} />
        <span className={s.fill} style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" min={min} max={max} step="1000" value={lo} aria-label={`${t('filter.price')} min`} onChange={(e) => onChange([Math.min(Number(e.target.value), hi), hi])} />
        <input type="range" min={min} max={max} step="1000" value={hi} aria-label={`${t('filter.price')} max`} onChange={(e) => onChange([lo, Math.max(Number(e.target.value), lo)])} />
      </div>
      <p className={s.priceLabel}>{formatAmd(lo)} – {formatAmd(hi)}</p>
    </>
  );
}

/** `value` = { collection: [], category: [], gender: [], family: [], intensity: [], notes: [], price: [min, max] } */
export default function FilterPanel({ facets, value, onChange }) {
  const { t } = useI18n();
  const toggle = (key, v) => {
    const set = new Set(value[key]);
    if (set.has(v)) set.delete(v); else set.add(v);
    onChange({ ...value, [key]: [...set] });
  };
  const group = (key, title, items, withAll) => items && items.length > 0 && (
    <Group title={title}>
      {withAll && <Option label={t('filter.all')} checked={value[key].length === 0} onChange={() => onChange({ ...value, [key]: [] })} />}
      {items.map((it) => <Option key={it.value} label={it.label} checked={value[key].includes(it.value)} onChange={() => toggle(key, it.value)} />)}
    </Group>
  );
  return (
    <div>
      {group('collection', t('filter.collection'), facets.collections.map((c) => ({ value: c.slug, label: c.name })), true)}
      {group('category', t('filter.category'), facets.categories.map((c) => ({ value: c.slug, label: c.name })))}
      {group('gender', t('filter.gender'), facets.genders.map((g) => ({ value: g, label: t(`gender.${g}`) })))}
      {group('family', t('filter.family'), facets.families.map((f) => ({ value: f.key, label: f.name })))}
      {group('intensity', t('filter.intensity'), facets.intensities.map((i) => ({ value: i, label: t(`intensity.${i}`) })))}
      {group('notes', t('filter.notes'), facets.notes.map((n) => ({ value: n.key, label: n.name })))}
      <Group title={t('filter.price')}>
        <PriceRange bounds={facets.price} value={value.price} onChange={(price) => onChange({ ...value, price })} />
      </Group>
    </div>
  );
}

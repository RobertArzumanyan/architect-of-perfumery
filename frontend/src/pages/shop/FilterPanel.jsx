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
  const min = Number(bounds.min); const max = Number(bounds.max);
  // All products at one price: there is no range to choose, so no slider (it could not move).
  if (!(max > min)) return <p className={s.priceLabel}>{formatAmd(min)}</p>;
  // 1 000 ֏ steps from the lowest price; the slider's own top is rounded UP to the next step so the real highest
  // price is always reachable (a plain 1 000 grid stopped below e.g. 24 500 ֏ and dropped the most expensive perfume).
  const STEP = 1000;
  const top = min + Math.ceil((max - min) / STEP) * STEP;
  const clamp = (v) => Math.min(max, Math.max(min, v));
  const lo = clamp(value[0] ?? min); const hi = clamp(value[1] ?? max);
  const pct = (v) => ((v - min) / (max - min)) * 100;
  const snap = (v) => clamp(Number(v));
  // The full range means "no price filter".
  const emit = (a, b) => onChange([a <= min ? undefined : a, b >= max ? undefined : b]);
  return (
    <>
      <div className={s.range}>
        <span className={s.track} />
        <span className={s.fill} style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }} />
        <input type="range" min={min} max={top} step={STEP} value={lo} aria-label={`${t('filter.price')} min`} style={{ zIndex: lo > (min + max) / 2 ? 2 : 1 }}
          aria-valuetext={formatAmd(lo)} onChange={(e) => emit(Math.min(snap(e.target.value), hi), hi)} />
        <input type="range" min={min} max={top} step={STEP} value={hi >= max ? top : hi} aria-label={`${t('filter.price')} max`}
          aria-valuetext={formatAmd(hi)} onChange={(e) => emit(lo, Math.max(snap(e.target.value), lo))} />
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

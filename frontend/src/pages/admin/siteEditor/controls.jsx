/** Small, dependency-free form controls for the editor's property panels. */
import { useEffect, useState } from 'react';
import s from './editor.module.css';

/** rgb()/rgba()/#rgb/#rrggbb → #rrggbb (for the native colour input). */
export function toHex(v) {
  if (!v) return '#000000';
  const t = String(v).trim();
  if (/^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(t)) return `#${t.slice(1).split('').map((c) => c + c).join('')}`.toLowerCase();
  const m = t.match(/rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i);
  if (m) return `#${[m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`;
  return '#000000';
}
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\)|transparent|[a-z]{3,20})$/i;

export function Field({ label, children, hint, action }) {
  return (
    <div className={s.field}>
      {(label || action) && <div className={s.fieldHead}><span>{label}</span>{action}</div>}
      {children}
      {hint && <div className={s.hint}>{hint}</div>}
    </div>
  );
}

export function Reset({ onClick, title = 'Վերականգնել կանխադրվածը' }) {
  return <button type="button" className={s.reset} onClick={onClick} title={title} aria-label={title}>↺</button>;
}

/** Colour: swatch (native picker) + editable text value. `value` = override or null; `fallback` = computed value. */
export function ColorField({ label, value, fallback, onChange, testid }) {
  const shown = value || fallback || '';
  const [txt, setTxt] = useState(shown);
  useEffect(() => { setTxt(shown); }, [shown]);
  const commit = (v) => { const t = v.trim(); if (!t) onChange(null); else if (COLOR.test(t)) onChange(t); else setTxt(shown); };
  return (
    <Field label={label} action={value ? <Reset onClick={() => onChange(null)} /> : null}>
      <div className={s.color} data-overridden={!!value}>
        <label className={s.swatch} style={{ background: shown || 'transparent' }}>
          <input type="color" value={toHex(shown)} onChange={(e) => onChange(e.target.value)} data-testid={testid ? `${testid}-picker` : undefined} aria-label={label} />
        </label>
        <input className={s.input} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value); }} spellCheck={false} data-testid={testid} aria-label={`${label} value`} />
      </div>
    </Field>
  );
}

/** Free CSS length/value with optional unit presets ("16px", "1.2", "0 24px"). */
export function TextField({ label, value, fallback, onChange, placeholder, testid, mono = true }) {
  const [txt, setTxt] = useState(value || '');
  useEffect(() => { setTxt(value || ''); }, [value]);
  const commit = () => { if ((txt || '') !== (value || '')) onChange(txt.trim() || null); };
  return (
    <Field label={label} action={value ? <Reset onClick={() => onChange(null)} /> : null}>
      <input className={s.input} data-mono={mono} value={txt} placeholder={placeholder || fallback || ''} onChange={(e) => setTxt(e.target.value)}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} spellCheck={false} data-testid={testid} aria-label={label} />
    </Field>
  );
}

/** Number + unit stepper. */
export function SizeField({ label, value, fallback, onChange, units = ['px', 'rem', '%'], step = 1, testid }) {
  const parse = (v) => { const m = String(v || '').match(/^(-?[\d.]+)\s*([a-z%]*)$/i); return m ? [m[1], m[2] || units[0]] : ['', units[0]]; };
  const [n, u] = parse(value || fallback);
  const [num, setNum] = useState(value ? n : '');
  useEffect(() => { setNum(value ? parse(value)[0] : ''); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (nv, nu = u) => { if (nv === '' || nv == null) onChange(null); else if (!Number.isNaN(Number(nv))) onChange(`${Number(nv)}${nu === '-' ? '' : nu}`); };
  return (
    <Field label={label} action={value ? <Reset onClick={() => onChange(null)} /> : null}>
      <div className={s.size}>
        <input className={s.input} type="number" step={step} value={num} placeholder={n} onChange={(e) => setNum(e.target.value)}
          onBlur={() => commit(num)} onKeyDown={(e) => { if (e.key === 'Enter') commit(num); }} data-testid={testid} aria-label={label} />
        <select className={s.unit} value={u} onChange={(e) => commit(num || n, e.target.value)} aria-label={`${label} unit`}>
          {units.map((x) => <option key={x} value={x}>{x === '-' ? '—' : x}</option>)}
        </select>
      </div>
    </Field>
  );
}

export function SelectField({ label, value, fallback, options, onChange, testid }) {
  return (
    <Field label={label} action={value ? <Reset onClick={() => onChange(null)} /> : null}>
      <select className={s.input} value={value || ''} onChange={(e) => onChange(e.target.value || null)} data-testid={testid} aria-label={label}>
        <option value="">{fallback ? `Կանխադրված (${String(fallback).slice(0, 28)})` : 'Կանխադրված'}</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </Field>
  );
}

export function Segmented({ value, options, onChange, size, testid, label }) {
  return (
    <div className={s.seg} data-size={size} role="radiogroup" aria-label={label} data-testid={testid}>
      {options.map(([v, l, title]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} data-active={value === v} title={title || undefined}
          onClick={() => onChange(v)} data-value={v}>{l}</button>
      ))}
    </div>
  );
}

export function Group({ title, children, open: initial = true, extra }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className={s.group} data-open={open}>
      <button type="button" className={s.groupHead} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={s.chev}>{open ? '▾' : '▸'}</span>{title}{extra && <span className={s.groupExtra}>{extra}</span>}
      </button>
      {open && <div className={s.groupBody}>{children}</div>}
    </section>
  );
}

/** 90 Dashboard and 91 Sales analytics — numbers from the database; charts are plain SVG (no chart library). */
import { useState } from 'react';
import s from './admin.module.css';
import { AdminHead, DataTable, fmt } from './kit';
import { LoadingState, ErrorState } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { adminApi } from '../../services/endpoints';
import { formatAmd } from '../../utils/format';

export function LineChart({ points, valueKey = 'sales', label }) {
  const w = 674; const h = 220;
  if (!points.length) return <p className="muted" style={{ marginTop: 16 }}>—</p>;
  const vals = points.map((p) => Number(p[valueKey]));
  const max = Math.max(...vals, 1);
  const xy = vals.map((v, i) => [points.length === 1 ? w / 2 : (i / (points.length - 1)) * w, h - (v / max) * (h - 20)]);
  return (
    <svg className={s.chart} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={label}>
      {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={w} y1={h - f * (h - 20)} y2={h - f * (h - 20)} stroke="#eeece6" />)}
      <polyline fill="none" stroke="var(--c-primary)" strokeWidth="2" points={xy.map((p) => p.join(',')).join(' ')} />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3" fill="var(--c-primary)"><title>{`${points[i].bucket}: ${formatAmd(vals[i])}`}</title></circle>)}
    </svg>
  );
}

export function BarChart({ items, label }) {
  const max = Math.max(...items.map((i) => Number(i.sales)), 1);
  return (
    <div role="img" aria-label={label} style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 16, height: 220, marginTop: 12, padding: '0 12px' }}>
      {items.map((it, i) => (
        <div key={it.slug || i} style={{ width: 54, flex: 'none', textAlign: 'center', fontSize: 11, color: 'var(--c-muted)' }} title={`${it.name}: ${formatAmd(Number(it.sales))}`}>
          <div style={{ height: `${(Number(it.sales) / max) * 170}px`, background: 'var(--c-primary)' }} />
          <div style={{ marginTop: 6, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.name || i + 1}</div>
        </div>
      ))}
    </div>
  );
}

const KPI = [['sales', 'Վաճառք', (v) => formatAmd(Number(v))], ['orders', 'Պատվերներ', String], ['bookings', 'Ամրագրումներ', String], ['customers', 'Հաճախորդներ', String]];

export default function Dashboard() {
  const { data, error, refetch } = useApi('admin:dashboard', () => adminApi.get('/dashboard', { days: 30 }));
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <AdminHead title="Dashboard" />
      <div className={s.kpis}>{KPI.map(([k, label, f]) => {
        const v = data.kpis[k]; const ch = v.change;
        return <div key={k} className={s.kpi}><span>{label}</span><strong>{f(v.value)}</strong><small data-neg={ch < 0}>{ch == null ? '—' : `${ch > 0 ? '+' : ''}${ch}%`}</small></div>;
      })}</div>
      <div className={s.charts}>
        <div className={s.panel}><h2>Վաճառքի դինամիկա</h2><LineChart points={data.salesSeries} label="Վաճառքի դինամիկա" /></div>
        <div className={s.panel}><h2>Ըստ հավաքածուի</h2><BarChart items={data.byCollection} label="Ըստ հավաքածուի" /></div>
      </div>
      <h3 className={s.sub}>Վերջին պատվերները</h3>
      <DataTable rows={data.recentOrders} columns={[
        { key: 'order_number', label: 'Պատվեր' }, { key: 'customer', label: 'Հաճախորդ' },
        { key: 'total_amd', label: 'Գումար', render: fmt.amd }, { key: 'status', label: 'Կարգավիճակ', render: fmt.status },
      ]} />
    </>
  );
}

export function Analytics() {
  const [group, setGroup] = useState('day');
  const { data, error, refetch } = useApi(`admin:analytics:${group}`, () => adminApi.get('/analytics/sales', { group }));
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const total = data.series.reduce((a, p) => a + Number(p.sales), 0);
  return (
    <>
      <AdminHead title="Sales analytics">
        {['day', 'week', 'month'].map((g) => <button key={g} type="button" className="pill" aria-pressed={group === g} onClick={() => setGroup(g)} style={{ padding: '6px 14px', border: '1px solid var(--c-input-border)', background: group === g ? 'var(--c-primary)' : '#fff', color: group === g ? '#fff' : 'inherit' }}>{g}</button>)}
      </AdminHead>
      <div className={s.kpis}>
        <div className={s.kpi}><span>Վաճառք</span><strong>{formatAmd(total)}</strong></div>
        <div className={s.kpi}><span>Պատվերներ</span><strong>{data.series.reduce((a, p) => a + p.orders, 0)}</strong></div>
        <div className={s.kpi}><span>5+1 նվերներ (հատ)</span><strong>{data.buy5get1.gift_units}</strong></div>
        <div className={s.kpi}><span>5+1 նվերների արժեք</span><strong>{formatAmd(Number(data.buy5get1.gift_value))}</strong></div>
      </div>
      <div className={s.charts}>
        <div className={s.panel}><h2>Վաճառքի դինամիկա</h2><LineChart points={data.series} label="Sales" /></div>
        <div className={s.panel}><h2>Ըստ հավաքածուի</h2><BarChart items={data.byCollection} label="By collection" /></div>
      </div>
    </>
  );
}

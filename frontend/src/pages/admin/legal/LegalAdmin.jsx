/**
 * Admin → «Իրավական էջեր» (bank VPOS compliance):
 *  - policies in Armenian / Russian / English: draft editor, live preview with the business details, publish,
 *    version history (published versions are immutable and stay readable at /policies/<key>/v/<n>);
 *  - company and contact details, commercial conditions (delivery, cancellation, returns, laboratory visit);
 *  - payment-system logos (official assets from the media library; shown only for working payment methods);
 *  - the merchant-approval readiness checklist.
 * Nothing is invented: a policy cannot be published while a business detail it uses is empty.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi, invalidate } from '../../../hooks/useApi';
import { adminApi } from '../../../services/endpoints';
import { useAuth } from '../../../store/AuthContext';
import { useTheme } from '../../../store/ThemeContext';
import { Button, Input, Select, Checkbox, Alert, LoadingState, ErrorState, Modal } from '../../../components/ui';
import { AdminHead } from '../kit';
import { MediaPicker } from '../siteEditor/MediaLibrary';
import { formatDate, formatTime } from '../../../utils/format';
import s from './legal.module.css';

const LANGS = [['hy', 'Հայերեն'], ['ru', 'Русский'], ['en', 'English']];
const POLICY_NAMES = {
  terms: 'Պայմաններ և դրույթներ', privacy: 'Գաղտնիության քաղաքականություն', 'personal-data': 'Անձնական տվյալների մշակման քաղաքականություն',
  cancellation: 'Չեղարկման քաղաքականություն', returns: 'Ապրանքի վերադարձի և գումարի վերադարձի քաղաքականություն', delivery: 'Առաքման և ծառայությունների մատուցման քաղաքականություն',
};
const STATUS = { draft: 'Սևագիր', published: 'Հրապարակված', superseded: 'Նախկին տարբերակ' };
const PROBLEMS = {
  TITLE_MISSING: 'վերնագիրը լրացված չէ', NO_SECTIONS: 'բաժիններ չկան', SECTION_TITLE_MISSING: 'բաժնի վերնագիրը լրացված չէ', SECTION_BODY_MISSING: 'բաժնի տեքստը լրացված չէ',
  SECTION_COUNT_MISMATCH: 'լեզուներում բաժինների քանակը տարբեր է', UNKNOWN_TOKENS: 'անհայտ {{token}}', TOKENS_DIFFER_BETWEEN_LANGUAGES: 'լեզուներում օգտագործված տվյալները տարբեր են',
};
const errMsg = (e) => {
  if (!e) return 'Սխալ';
  if (e.code === 'LEGAL_INFO_MISSING') return `Հրապարակել հնարավոր չէ․ լրացրեք՝ ${(e.details.missing || []).map((m) => m.label).join('; ')}`;
  if (e.code === 'VALIDATION_FAILED' && Array.isArray(e.details)) return `Ստուգեք տվյալները՝ ${e.details.map((d) => PROBLEMS[d.code] || d.path).join('; ')}`;
  return e.message || e.code || 'Սխալ';
};
const when = (d) => (d ? `${formatDate(d)} ${formatTime(d)}` : '—');

export default function LegalAdmin() {
  const [tab, setTab] = useState('policies');
  const TABS = [['policies', 'Փաստաթղթեր'], ['business', 'Ընկերության տվյալներ'], ['conditions', 'Պայմաններ'], ['logos', 'Վճարային լոգոներ'], ['readiness', 'Պատրաստվածություն']];
  return (
    <div data-testid="legal-admin">
      <AdminHead title="Իրավական էջեր և վաճառողի տվյալներ" />
      <p className={s.hint}>Բանկի (IDBank VPOS) և Idram-ի պահանջներով պարտադիր տեղեկությունները՝ հայերեն, ռուսերեն և անգլերեն։ Սևագրերը պետք է ստուգվեն սեփականատիրոջ և իրավաբանի կողմից մինչև հրապարակումը։</p>
      <div className={s.tabs} role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`legal-tab-${k}`}>{l}</button>)}</div>
      {tab === 'policies' && <Policies />}
      {tab === 'business' && <Business />}
      {tab === 'conditions' && <Conditions />}
      {tab === 'logos' && <Logos />}
      {tab === 'readiness' && <Readiness />}
    </div>
  );
}

/* ------------------------------------------------------------------ policies */
function Policies() {
  const { data, error, refetch } = useApi('admin:legal:policies', () => adminApi.get('/legal/policies'), { staleMs: 0 });
  const [open, setOpen] = useState(null);
  if (open) return <PolicyEditor policyKey={open} onClose={() => { setOpen(null); refetch(); }} />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <table className={s.table} data-testid="legal-policies">
      <thead><tr><th>Փաստաթուղթ</th><th>Հրապարակված</th><th>Սևագիր</th><th>Բացակայող տվյալներ</th><th /></tr></thead>
      <tbody>{data.items.map((p) => (
        <tr key={p.key} data-testid={`policy-row-${p.key}`}>
          <td><b>{POLICY_NAMES[p.key]}</b><br /><a href={`/hy/policies/${p.key}`} target="_blank" rel="noreferrer" className={s.hint}>/policies/{p.key}</a></td>
          <td>{p.published ? <span className={s.ok}>v{p.published.version} · {when(p.published.publishedAt)}</span> : <span className={s.bad}>Չի հրապարակվել</span>}</td>
          <td>{p.draft ? `v${p.draft.version} · ${when(p.draft.updatedAt)}` : '—'}</td>
          <td>{p.draft ? (p.draft.missing.length ? <span className={s.warn}>{p.draft.missing.map((m) => m.label).join('; ')}</span> : <span className={s.ok}>Ամբողջական է</span>) : '—'}</td>
          <td><Button size="sm" onClick={() => setOpen(p.key)} data-testid={`policy-edit-${p.key}`}>Խմբագրել</Button></td>
        </tr>
      ))}</tbody>
    </table>
  );
}

const emptyLang = () => ({ title: '', summary: '', sections: [] });

function PolicyEditor({ policyKey, onClose }) {
  const { can } = useAuth();
  const { refresh } = useTheme();
  const { data, error, refetch } = useApi(`admin:legal:policy:${policyKey}`, () => adminApi.get(`/legal/policies/${policyKey}`), { staleMs: 0 });
  const [content, setContent] = useState(null);
  const [lang, setLang] = useState('hy');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState(null); // history version shown in a modal
  useEffect(() => { if (data && !content) setContent(JSON.parse(JSON.stringify(data.editable))); }, [data, content]);
  const missing = useMemo(() => new Set(((data && data.missing) || []).map((m) => m.token)), [data]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data || !content) return <LoadingState />;

  const c = content[lang] || emptyLang();
  const update = (fn) => { setContent((x) => { const n = JSON.parse(JSON.stringify(x)); fn(n); return n; }); setDirty(true); };
  const setField = (f, v) => update((n) => { n[lang][f] = v; });
  const setSec = (i, f, v) => update((n) => { n[lang].sections[i][f] = v; });
  // Sections are added / removed / moved in ALL languages at once, so the three versions stay equivalent.
  const addSec = () => update((n) => LANGS.forEach(([l]) => n[l].sections.push({ title: '', body: '' })));
  const delSec = (i) => { if (window.confirm('Ջնջե՞լ այս բաժինը բոլոր երեք լեզուներում։')) update((n) => LANGS.forEach(([l]) => n[l].sections.splice(i, 1))); };
  const moveSec = (i, d) => update((n) => LANGS.forEach(([l]) => { const a = n[l].sections; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; }));

  const save = async () => {
    setBusy(true); setMsg(null);
    try { await adminApi.put(`/legal/policies/${policyKey}/draft`, { content, changeNote: note || undefined }); setDirty(false); setMsg({ tone: 'success', text: 'Սևագիրը պահպանված է։' }); await refetch(); }
    catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(false); }
  };
  const publish = async () => {
    if (!window.confirm('Հրապարակե՞լ։ Նոր տարբերակը անմիջապես կերևա կայքում, և նոր պատվերներն ու ամրագրումները կպահանջեն դրա ընդունումը։')) return;
    setBusy(true); setMsg(null);
    try {
      if (dirty || !data.draft) await adminApi.put(`/legal/policies/${policyKey}/draft`, { content, changeNote: note || undefined });
      const r = await adminApi.post(`/legal/policies/${policyKey}/publish`, { changeNote: note || undefined });
      setDirty(false); setMsg({ tone: 'success', text: `Հրապարակված է՝ տարբերակ ${r.version}։` }); invalidate('admin:legal'); refresh().catch(() => {}); await refetch();
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); await refetch(); } finally { setBusy(false); }
  };
  const discard = async () => {
    if (!window.confirm('Չեղարկե՞լ սևագիրը։')) return;
    try { await adminApi.del(`/legal/policies/${policyKey}/draft`); setContent(null); setDirty(false); await refetch(); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
  };
  const openVersion = async (v) => { try { setView(await adminApi.get(`/legal/policies/${policyKey}/versions/${v}`)); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } };
  const preview = data.preview[lang];

  return (
    <div data-testid="policy-editor">
      <div className={s.spread}>
        <h2 style={{ fontSize: 20 }}>{POLICY_NAMES[policyKey]}</h2>
        <Button variant="secondary" size="sm" onClick={onClose}>← Ցանկ</Button>
      </div>
      <p className={s.hint}>
        {data.published ? `Հրապարակված տարբերակ՝ ${data.published.version} (${when(data.published.publishedAt)})։ ` : 'Դեռ չի հրապարակվել։ '}
        {data.draft ? `Սևագիր՝ տարբերակ ${data.draft.version}։` : 'Պահպանելիս կստեղծվի նոր սևագիր տարբերակ։'}
        {' '}Ընկերության և պայմանների տվյալները տեղադրվում են {'{{…}}'} դաշտերի միջոցով «Ընկերության տվյալներ» և «Պայմաններ» բաժիններից։
      </p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {data.missing.length > 0 && <Alert tone="warn">Հրապարակելու համար լրացրեք՝ {data.missing.map((m) => `${m.label} (${m.locales.join(', ')})`).join('; ')}</Alert>}
      {data.problems.length > 0 && <Alert tone="warn">Կառուցվածք՝ {data.problems.map((p) => PROBLEMS[p.code] || p.code).join('; ')}</Alert>}
      <div className={s.layout} style={{ marginTop: 16 }}>
        <div className={s.card}>
          <div className={s.spread}>
            <div className={s.langs}>{LANGS.map(([l, n]) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} data-testid={`lang-${l}`}>{n}</button>)}</div>
            <span className={s.hint}>{c.sections.length} բաժին</span>
          </div>
          <div style={{ marginTop: 12 }}>
            <Input label="Վերնագիր" value={c.title} onChange={(e) => setField('title', e.target.value)} data-testid="policy-title" />
            <Input label="Համառոտ նկարագրություն" multiline rows={2} value={c.summary} onChange={(e) => setField('summary', e.target.value)} />
          </div>
          {c.sections.map((sec, i) => (
            <div key={i} className={s.section} data-testid={`policy-section-${i}`}>
              <div className={s.sectionHead}>
                <span>Բաժին {i + 1}</span>
                <span className={s.row}>
                  <button type="button" className={s.iconBtn} onClick={() => moveSec(i, -1)} aria-label="Վեր">↑</button>
                  <button type="button" className={s.iconBtn} onClick={() => moveSec(i, 1)} aria-label="Վար">↓</button>
                  <button type="button" className={s.iconBtn} onClick={() => delSec(i)}>Ջնջել</button>
                </span>
              </div>
              <Input label="Բաժնի վերնագիր" value={sec.title} onChange={(e) => setSec(i, 'title', e.target.value)} />
              <Input label="Տեքստ (դատարկ տող՝ նոր պարբերություն, «- »՝ ցանկի տարր)" multiline rows={6} value={sec.body} onChange={(e) => setSec(i, 'body', e.target.value)} />
            </div>
          ))}
          <div className={s.row} style={{ marginTop: 12 }}><Button variant="secondary" size="sm" onClick={addSec}>+ Բաժին (բոլոր լեզուներում)</Button></div>
          <div style={{ marginTop: 20 }}><Input label="Փոփոխության նկարագրություն (պատմության համար)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></div>
          <div className={s.row} style={{ marginTop: 12 }}>
            <Button onClick={save} loading={busy} data-testid="policy-save">Պահպանել սևագիրը</Button>
            {can('legal.publish') && <Button variant="secondary" onClick={publish} loading={busy} data-testid="policy-publish">Հրապարակել</Button>}
            {data.draft && data.published && <Button variant="secondary" onClick={discard}>Չեղարկել սևագիրը</Button>}
            {dirty && <span className={s.warn}>Կան չպահպանված փոփոխություններ</span>}
          </div>
        </div>
        <div>
          <div className={s.card}>
            <h3>Նախադիտում ({LANGS.find(([l]) => l === lang)[1]})</h3>
            <p className={s.hint}>Ինչպես կերևա կայքում՝ վերջին պահպանված տարբերակով։ Լրացված չտվյալները նշվում են դատարկ։</p>
            <div className={s.preview} data-testid="policy-preview">
              <b>{preview.title}</b>{preview.summary && `\n${preview.summary}`}
              {preview.sections.map((x, i) => <div key={i}><h4>{x.title}</h4>{x.body}</div>)}
            </div>
          </div>
          <div className={s.card}>
            <h3>Տվյալների դաշտեր</h3>
            <p className={s.hint}>Սեղմեք՝ պատճենելու համար։ Կարմիրները դեռ լրացված չեն։</p>
            <div className={s.tokens}>{data.tokens.map((tk) => <code key={tk.key} title={tk.label} data-missing={missing.has(tk.key)} onClick={() => navigator.clipboard && navigator.clipboard.writeText(`{{${tk.key}}}`)}>{`{{${tk.key}}}`}</code>)}</div>
          </div>
          <div className={s.card} data-testid="policy-history">
            <h3>Տարբերակների պատմություն</h3>
            <table className={s.table}><thead><tr><th>Տ.</th><th>Կարգավիճակ</th><th>Հրապարակված</th><th>Նշում</th></tr></thead>
              <tbody>{data.versions.map((v) => (
                <tr key={v.id}><td><button type="button" className={s.iconBtn} onClick={() => openVersion(v.version)}>v{v.version}</button></td>
                  <td><span className={s.status}>{STATUS[v.status]}</span></td><td>{v.published_at ? `${when(v.published_at)}${v.published_by_name ? ` · ${v.published_by_name}` : ''}` : '—'}</td><td>{v.change_note || ''}</td></tr>
              ))}</tbody></table>
          </div>
        </div>
      </div>
      {view && (
        <Modal open onClose={() => setView(null)} wide>
          <div style={{ padding: 24 }}>
            <h2 style={{ fontSize: 18 }}>{POLICY_NAMES[policyKey]} · v{view.version} · {STATUS[view.status]}</h2>
            <p className={s.hint}>{view.published_at ? `Հրապարակված՝ ${when(view.published_at)}${view.published_by_name ? `, ${view.published_by_name}` : ''}։ Ընդունումներ՝ ${view.acceptances}։` : 'Սևագիր'} {view.change_note}</p>
            {view.status !== 'draft' && <p className={s.hint}>Հանրային հղում՝ <a href={`/hy/policies/${policyKey}/v/${view.version}`} target="_blank" rel="noreferrer">/policies/{policyKey}/v/{view.version}</a></p>}
            <div className={s.langs} style={{ margin: '8px 0' }}>{LANGS.map(([l, n]) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{n}</button>)}</div>
            <div className={s.preview}>{(() => { const v = (view.rendered || view.content)[lang]; return <><b>{v.title}</b>{v.summary && `\n${v.summary}`}{v.sections.map((x, i) => <div key={i}><h4>{x.title}</h4>{x.body}</div>)}</>; })()}</div>
          </div>
        </Modal>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ business profile */
const L3 = ({ label, value, onChange, multiline, testid }) => (
  <>{LANGS.map(([l, n]) => <Input key={l} label={`${label} (${n})`} value={(value && value[l]) || ''} multiline={multiline} rows={multiline ? 3 : undefined}
    onChange={(e) => onChange({ ...(value || {}), [l]: e.target.value })} data-testid={testid ? `${testid}-${l}` : undefined} />)}</>
);
const NETWORKS = ['instagram', 'facebook', 'tiktok', 'telegram', 'whatsapp', 'viber', 'youtube', 'linkedin', 'x', 'pinterest', 'website'];

function useProfile() {
  const q = useApi('admin:legal:profile', () => adminApi.get('/legal/business-profile'), { staleMs: 0 });
  const [p, setP] = useState(null);
  useEffect(() => { if (q.data) setP(JSON.parse(JSON.stringify(q.data))); }, [q.data]);
  return { ...q, p, setP };
}
const clean3 = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => ['hy', 'ru', 'en'].includes(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.trim()]));

function Business() {
  const { p, setP, error, refetch } = useProfile();
  const { refresh } = useTheme();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!p) return <LoadingState />;
  const set = (k, v) => setP({ ...p, [k]: v });
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await adminApi.patch('/legal/business-profile', {
        legal_name: clean3(p.legal_name), legal_address: clean3(p.legal_address), address: clean3(p.address), working_hours: clean3(p.working_hours),
        tax_id: (p.tax_id || '').trim() || null, registration_number: (p.registration_number || '').trim() || null,
        phone: (p.phone || '').trim() || null, email: (p.email || '').trim() || null,
        social_links: (p.social_links || []).filter((x) => x.url && x.url.trim()).map((x) => ({ network: x.network, url: x.url.trim() })),
      });
      setMsg({ tone: 'success', text: 'Պահպանված է։ Հրապարակված փաստաթղթերը կթարմացվեն միայն վերահրապարակելուց հետո։' }); refresh().catch(() => {}); invalidate('admin:legal'); refetch();
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(false); }
  };
  const social = p.social_links || [];
  return (
    <div data-testid="legal-business">
      <p className={s.hint}>Լրացրեք միայն իրական, պետական գրանցման փաստաթղթերով հաստատված տվյալներ։ Դրանք ցուցադրվում են կայքի ստորին հատվածում, «Կապ մեզ հետ» էջում, վճարման էջում և իրավական փաստաթղթերում։</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className={s.card}><h3>Ընկերություն</h3><div className={s.grid}>
        <L3 label="Իրավաբանական անվանում (ներառյալ կազմակերպաիրավական ձևը)" value={p.legal_name} onChange={(v) => set('legal_name', v)} testid="biz-legal-name" />
        <Input label="ՀՎՀՀ" value={p.tax_id || ''} onChange={(e) => set('tax_id', e.target.value)} data-testid="biz-tax-id" />
        <Input label="Պետական գրանցման համար" value={p.registration_number || ''} onChange={(e) => set('registration_number', e.target.value)} data-testid="biz-reg" />
        <L3 label="Իրավաբանական հասցե" value={p.legal_address} onChange={(v) => set('legal_address', v)} testid="biz-legal-address" />
      </div></div>
      <div className={s.card}><h3>Կոնտակտներ</h3><div className={s.grid}>
        <Input label="Հեռախոս" value={p.phone || ''} onChange={(e) => set('phone', e.target.value)} placeholder="+374 …" data-testid="biz-phone" />
        <Input label="Էլ. փոստ" type="email" value={p.email || ''} onChange={(e) => set('email', e.target.value)} data-testid="biz-email" />
        <L3 label="Խանութի / լաբորատորիայի հասցե" value={p.address} onChange={(v) => set('address', v)} testid="biz-address" />
        <L3 label="Աշխատանքային ժամեր" value={p.working_hours} onChange={(v) => set('working_hours', v)} testid="biz-hours" />
      </div></div>
      <div className={s.card}><h3>Սոցիալական ցանցեր</h3>
        {social.map((x, i) => (
          <div key={i} className={s.row} style={{ marginBottom: 8 }}>
            <Select value={x.network} onChange={(e) => set('social_links', social.map((y, j) => (j === i ? { ...y, network: e.target.value } : y)))} options={NETWORKS.map((n) => ({ value: n, label: n }))} />
            <Input value={x.url} placeholder="https://…" onChange={(e) => set('social_links', social.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
            <button type="button" className={s.iconBtn} onClick={() => set('social_links', social.filter((_, j) => j !== i))}>Ջնջել</button>
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => set('social_links', [...social, { network: 'instagram', url: '' }])}>+ Ավելացնել</Button>
      </div>
      <div className={s.row} style={{ marginTop: 16 }}><Button onClick={save} loading={busy} data-testid="biz-save">Պահպանել</Button></div>
    </div>
  );
}

/* ------------------------------------------------------------------ conditions */
const COND_TEXT = [
  ['delivery_area', 'Առաքման տարածքը (օր.՝ որ քաղաքներ/մարզեր)'], ['delivery_timeframe', 'Առաքման ժամկետները'],
  ['order_cancellation', 'Պատվերի չեղարկումը հաճախորդի կողմից (մինչև երբ և ինչպես)'], ['returns_conditions', 'Պատշաճ որակի ապրանքի վերադարձի պայմանները (օր.՝ բացված օծանելիք)'],
  ['refund_cod_method', 'Կանխիկ վճարված պատվերների գումարի վերադարձի եղանակը'], ['booking_payment', 'Լաբորատորիայի այցի վճարման կարգը (երբ և ինչպես)'],
  ['privacy_retention', 'Անձնական տվյալների պահպանման ժամկետները'],
];
function Conditions() {
  const { p, setP, error, refetch } = useProfile();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!p) return <LoadingState />;
  const cond = p.conditions || {};
  const setC = (k, v) => setP({ ...p, conditions: { ...cond, [k]: v } });
  const lab = p.lab || {};
  const setLab = (k, v) => setP({ ...p, lab: { ...lab, [k]: v } });
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const conditions = { returns_period_days: num(cond.returns_period_days), refund_processing_days: num(cond.refund_processing_days), complaints_response_days: num(cond.complaints_response_days) };
      COND_TEXT.forEach(([k]) => { conditions[k] = clean3(cond[k]); });
      await adminApi.patch('/legal/business-profile', { conditions, lab: { cancel_window_min: lab.cancel_window_min == null || lab.cancel_window_min === '' ? null : Math.round(Number(lab.cancel_window_min)), visit_price_amd: num(lab.visit_price_amd) } });
      setMsg({ tone: 'success', text: 'Պահպանված է։' }); invalidate('admin:legal'); invalidate('booking:'); refetch();
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(false); }
  };
  return (
    <div data-testid="legal-conditions">
      <p className={s.hint}>Այս պայմանները բիզնեսի որոշումներ են․ լրացրեք միայն սեփականատիրոջ (և իրավաբանի) կողմից հաստատված արժեքներ։ Առաքման եղանակներն ու գները խմբագրվում են <Link to="/admin/delivery">Delivery settings</Link> էջում, վճարման եղանակները՝ <Link to="/admin/payments">Payment settings</Link> էջում, նվեր քարտի ժամկետը՝ Settings → business rule D16 (պետք է հաստատված լինի)։</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className={s.card}><h3>Ժամկետներ</h3><div className={s.grid}>
        <Input label="Վերադարձի հայտի ժամկետը (օրացուցային օր)" type="number" min={1} value={cond.returns_period_days ?? ''} onChange={(e) => setC('returns_period_days', e.target.value)} data-testid="cond-returns-days" />
        <Input label="Գումարի վերադարձը նախաձեռնելու ժամկետը (աշխ. օր)" type="number" min={1} value={cond.refund_processing_days ?? ''} onChange={(e) => setC('refund_processing_days', e.target.value)} data-testid="cond-refund-days" />
        <Input label="Բողոքներին պատասխանելու ժամկետը (աշխ. օր)" type="number" min={1} value={cond.complaints_response_days ?? ''} onChange={(e) => setC('complaints_response_days', e.target.value)} data-testid="cond-complaints-days" />
      </div></div>
      <div className={s.card}><h3>Լաբորատորիայի այց</h3><div className={s.grid}>
        <Input label="Այցի արժեքը (֏), 0՝ անվճար" type="number" min={0} value={lab.visit_price_amd ?? ''} onChange={(e) => setLab('visit_price_amd', e.target.value)} data-testid="cond-lab-price" />
        <Input label="Առցանց չեղարկում՝ այցից առնվազն (րոպե առաջ)" type="number" min={0} value={lab.cancel_window_min ?? ''} onChange={(e) => setLab('cancel_window_min', e.target.value)} data-testid="cond-lab-cancel" />
      </div><p className={s.hint}>Արժեքը ցուցադրվում է ամրագրման էջում և վճարվում է այցի ժամանակ (առցանց կանխավճարը միացված չէ՝ D13)։</p></div>
      {COND_TEXT.map(([k, label]) => <div key={k} className={s.card}><h3>{label}</h3><div className={s.grid}><L3 label="Տեքստ" value={cond[k]} onChange={(v) => setC(k, v)} multiline testid={`cond-${k}`} /></div></div>)}
      <div className={s.row} style={{ marginTop: 16 }}><Button onClick={save} loading={busy} data-testid="cond-save">Պահպանել</Button></div>
    </div>
  );
}

/* ------------------------------------------------------------------ payment logos */
function Logos() {
  const { data, error, refetch } = useApi('admin:legal:brands', () => adminApi.get('/legal/payment-brands'), { staleMs: 0 });
  const ready = useApi('admin:legal:readiness', () => adminApi.get('/legal/readiness'), { staleMs: 0 });
  const { refresh } = useTheme();
  const [picking, setPicking] = useState(null);
  const [msg, setMsg] = useState(null);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  const methods = (ready.data && ready.data.paymentMethods) || [];
  const patch = async (key, body) => {
    setMsg(null);
    try { await adminApi.patch(`/legal/payment-brands/${key}`, body); refetch(); refresh().catch(() => {}); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
  };
  return (
    <div data-testid="legal-logos">
      <p className={s.hint}>Օգտագործեք միայն պաշտոնական լոգոները (IDBank, ArCa, Visa, Mastercard, Idram) — ստացեք դրանք բանկից կամ համակարգերի brand guideline-ներից և վերբեռնեք Մեդիա գրադարան (PNG/WebP)։ Կայքում լոգոն երևում է միայն եթե այն միացված է, <b>և</b> համապատասխան վճարման եղանակը իրականում աշխատում է։</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <table className={s.table}><thead><tr><th>Համակարգ</th><th>Վճարման եղանակ</th><th>Լոգո</th><th>Ցուցադրել</th><th>Կայքում</th></tr></thead>
        <tbody>{data.items.map((b) => {
          const working = methods.includes(b.method);
          return (
            <tr key={b.key} data-testid={`brand-${b.key}`}>
              <td><b>{b.name}</b></td>
              <td>{b.method === 'card' ? 'Բանկային քարտ' : 'Idram'} {working ? <span className={s.ok}>· աշխատում է</span> : <span className={s.warn}>· չի աշխատում</span>}</td>
              <td className={s.logoCell}>{b.url ? <img src={b.url} alt={b.name} /> : <span className={s.hint}>չկա</span>}
                <div className={s.row} style={{ marginTop: 6 }}><button type="button" className={s.iconBtn} onClick={() => setPicking(b.key)}>Ընտրել</button>
                  {b.media_id && <button type="button" className={s.iconBtn} onClick={() => patch(b.key, { media_id: null, is_visible: false })}>Հեռացնել</button>}</div></td>
              <td><Checkbox type="toggle" checked={b.is_visible} disabled={!b.media_id} onChange={(v) => patch(b.key, { is_visible: v })} /></td>
              <td>{b.is_visible && working ? <span className={s.ok}>Ցուցադրվում է</span> : <span className={s.hint}>Չի ցուցադրվում</span>}</td>
            </tr>
          );
        })}</tbody></table>
      <MediaPicker open={!!picking} onClose={() => setPicking(null)} onPick={(m) => { const k = picking; setPicking(null); patch(k, { media_id: m.id }); }} />
    </div>
  );
}

/* ------------------------------------------------------------------ readiness */
const READY_LABELS = {
  'company.legalName': 'Իրավաբանական անվանում (3 լեզու)', 'company.taxId': 'ՀՎՀՀ', 'company.registrationNumber': 'Պետական գրանցման համար',
  'company.legalAddress': 'Իրավաբանական հասցե (3 լեզու)', 'company.address': 'Գործունեության հասցե (3 լեզու)', 'contact.phone': 'Հեռախոս', 'contact.email': 'Էլ. փոստ',
  'contact.hours': 'Աշխատանքային ժամեր (3 լեզու)', 'lab.price': 'Լաբորատորիայի այցի արժեք', 'logos.card': 'Քարտային համակարգերի լոգոներ', 'logos.idram': 'Idram լոգո',
  'payments.cardGatewayLive': 'Բանկային քարտերի իրական (production) ինտեգրում', 'content.noPlaceholders': 'Ժամանակավոր (placeholder) բովանդակություն չկա',
};
function Readiness() {
  const { data, error, refetch } = useApi('admin:legal:readiness', () => adminApi.get('/legal/readiness'), { staleMs: 0 });
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <div data-testid="legal-readiness">
      <Alert tone={data.ready ? 'success' : 'warn'}>{data.ready ? 'Բոլոր ստուգումներն անցել են։' : 'Կայքը դեռ պատրաստ չէ բանկի ստուգմանը․ տես ստորև։'}</Alert>
      <table className={s.table} style={{ marginTop: 12 }}><tbody>{data.items.map((i) => (
        <tr key={i.key}><td>{i.ok ? <span className={s.ok}>✓</span> : <span className={s.bad}>✗</span>}</td>
          <td>{i.key.startsWith('policy.') ? POLICY_NAMES[i.key.slice(7)] : READY_LABELS[i.key] || i.key}</td>
          <td className={s.hint}>{typeof i.detail === 'object' && i.detail ? Object.entries(i.detail).map(([k, v]) => `${k}: ${v}`).join(', ') : i.detail || ''}</td></tr>
      ))}</tbody></table>
    </div>
  );
}

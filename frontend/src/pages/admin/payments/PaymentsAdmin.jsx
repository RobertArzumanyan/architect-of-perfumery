/**
 * Admin — Payment settings (online payments switch, payment methods, card gateway configuration) and
 * Payment transactions (search, filters, verified bank responses, history, re-verification, refunds).
 * Secrets are write-only: the API never returns them, the form never shows them (only "saved" markers).
 */
import { useEffect, useMemo, useState } from 'react';
import { useApi } from '../../../hooks/useApi';
import { adminApi } from '../../../services/endpoints';
import { useAuth } from '../../../store/AuthContext';
import { Button, Input, Select, Checkbox, Alert, StatusBadge, Modal, LoadingState, ErrorState } from '../../../components/ui';
import { AdminHead, fmt } from '../kit';
import a from '../admin.module.css';
import s from './payments.module.css';

/* ------------------------------------------------------------------ shared labels */
const PAY_STATUS = {
  created: ['Ստեղծված', 'neutral'], pending: ['Սպասում է բանկին', 'warning'], processing: ['Ստուգվում է', 'warning'],
  paid: ['Վճարված', 'success'], failed: ['Չհաջողված', 'danger'], cancelled: ['Չեղարկված', 'neutral'], expired: ['Ժամկետանց', 'neutral'],
  refunded: ['Վերադարձված', 'neutral'], partially_refunded: ['Մասնակի վերադարձ', 'neutral'],
};
const PayStatus = ({ v }) => (v ? <StatusBadge status={v} tone={(PAY_STATUS[v] || [])[1]}>{(PAY_STATUS[v] || [v])[0]}</StatusBadge> : '—');
const GW_STATUS = {
  active: ['Ակտիվ', 'success'], ready: ['Պատրաստ է ակտիվացման', 'success'], untested: ['Պահանջվում է կապի ստուգում', 'warning'],
  incomplete: ['Լրացված չէ', 'warning'], not_configured: ['Կարգավորված չէ', 'neutral'], blocked: ['Արգելափակված', 'danger'],
  awaiting_adapter: ['Սպասում է բանկի API փաստաթղթերին', 'warning'],
};
const BLOCKER = {
  ONLINE_PAYMENTS_DISABLED: 'Առցանց վճարումներն անջատված են։', NO_ACTIVE_GATEWAY: 'Ակտիվ վճարային համակարգ չկա։',
  ADAPTER_NOT_IMPLEMENTED: 'Բանկի ինտեգրումը դեռ իրականացված չէ (սպասում է պաշտոնական API փաստաթղթերին)։', NOT_CONFIGURED: 'Կարգավորումները պահպանված չեն։',
  CREDENTIALS_INCOMPLETE: 'Պարտադիր դաշտերը լրացված չեն։', ENCRYPTION_KEY_MISSING: 'Սերվերում բացակայում է PAYMENT_CONFIG_KEY-ը։',
  PRODUCTION_NOT_SUPPORTED: 'Այս համակարգը production ռեժիմ չունի։', HTTPS_REQUIRED: 'Production ռեժիմի համար պահանջվում են HTTPS հասցեներ։',
  TEST_MODE_IN_PRODUCTION: 'Աշխատող սերվերում թեստային ռեժիմը չի թույլատրվում։', GATEWAY_UNAVAILABLE_ON_SERVER: 'Ակտիվ համակարգը հասանելի չէ այս սերվերում։',
};
const errMsg = (e) => (e && (e.message || e.code)) || 'Սխալ';

/* ================================================================== Payment settings */
export function PaymentSettings() {
  const { data, error, refetch } = useApi('admin:payment-gateways', () => adminApi.get('/payment-gateways'), { staleMs: 0 });
  const methods = useApi('admin:payments', () => adminApi.get('/settings/payments'), { staleMs: 0 });
  const [selected, setSelected] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    if (data && !selected) setSelected((data.gateways.find((g) => g.config && g.config.isActive) || data.gateways[0] || {}).key || null);
  }, [data, selected]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data || !methods.data) return <LoadingState />;
  const reload = () => { refetch(); methods.refetch(); };
  const toggleMethod = async (provider, v) => {
    setMsg(null);
    try { await adminApi.patch(`/settings/payments/${provider}`, { is_enabled: v }); reload(); } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); }
  };
  const row = (p) => methods.data.items.find((x) => x.provider === p) || {};
  const gw = data.gateways.find((g) => g.key === selected);
  const idram = (data.wallets || []).find((w) => w.key === 'idram');

  return (
    <div data-testid="payment-settings">
      <AdminHead title="Վճարման կարգավորումներ" />
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <section className={s.status} data-ok={data.checkoutAvailable} data-testid="payments-status">
        <div>
          <span className={s.dot} />
          <div>
            <strong>{data.checkoutAvailable ? 'Քարտով առցանց վճարումն ակտիվ է' : 'Քարտով առցանց վճարումը հասանելի չէ'}</strong>
            <p>{data.checkoutAvailable
              ? `Համակարգ՝ ${(data.gateways.find((g) => g.key === data.active) || {}).label} · ${(data.gateways.find((g) => g.key === data.active) || { config: {} }).config.mode === 'production' ? 'Production' : 'Թեստային ռեժիմ'}`
              : BLOCKER[data.checkoutBlocker] || data.checkoutBlocker}</p>
          </div>
        </div>
        <ul className={s.checks}>
          <li data-ok={data.encryptionReady}>{data.encryptionReady ? 'Տվյալների գաղտնագրումը միացված է' : 'PAYMENT_CONFIG_KEY սահմանված չէ'}</li>
          <li data-ok={data.publicUrls.https}>{data.publicUrls.https ? 'HTTPS հասցեներ' : 'Հասցեները HTTPS չեն (միայն թեստ)'}</li>
          <li data-ok>{data.environment === 'production' ? 'Աշխատող սերվեր' : `Միջավայր՝ ${data.environment}`}</li>
        </ul>
      </section>

      <h3 className={a.sub} style={{ marginTop: 28 }}>Վճարման եղանակներ</h3>
      <div className={s.methods}>
        <div className={a.toggleRow}>
          <div><strong>Բանկային քարտ (առցանց)</strong><p className="muted">Հաճախորդը վճարում է բանկի պաշտպանված էջում․ քարտի տվյալները չեն անցնում կայքով։</p></div>
          <Checkbox type="toggle" checked={!!data.onlineEnabled} onChange={(v) => toggleMethod('card_gateway', v)} data-testid="toggle-online" aria-label="Online card payments" />
        </div>
        <div className={a.toggleRow}>
          <div><strong>Վճարում ստանալիս</strong><p className="muted">Կանխիկ կամ քարտով՝ առաքիչին։</p></div>
          <Checkbox type="toggle" checked={!!row('cod').is_enabled} onChange={(v) => toggleMethod('cod', v)} aria-label="Cash on delivery" />
        </div>
        <div className={a.toggleRow}>
          <div><strong>Idram</strong><p className="muted">{idram && idram.source === 'admin' ? 'Տվյալները պահպանված են ադմին վահանակում (գաղտնագրված)։'
            : idram && idram.source === 'environment' ? 'Օգտագործվում են սերվերի միջավայրի տվյալները (IDRAM_*)։ Կարող եք դրանք մուտքագրել ստորև։'
              : 'Մուտքագրեք Idram-ի տվյալները ստորև՝ մեթոդը միացնելու համար։'}</p></div>
          <Checkbox type="toggle" checked={!!row('idram').is_enabled} onChange={(v) => toggleMethod('idram', v)} aria-label="Idram" />
        </div>
        {idram && <WalletEditor key={idram.config ? idram.config.updatedAt : 'new'} w={idram} onChanged={(text) => { setMsg({ tone: 'ok', text }); reload(); }} />}
      </div>

      <h3 className={a.sub} style={{ marginTop: 28 }}>Քարտային վճարային համակարգ (բանկ)</h3>
      <div className={s.gwLayout}>
        <nav className={s.gwList} aria-label="Gateways">
          {data.gateways.map((g) => (
            <button key={g.key} type="button" className={s.gwItem} data-active={g.key === selected} onClick={() => setSelected(g.key)} data-testid={`gw-${g.key}`}>
              <span className={s.gwName}>{g.label}{g.config && g.config.isActive && <em>Ակտիվ</em>}</span>
              <StatusBadge status={g.status} tone={(GW_STATUS[g.status] || [])[1]}>{(GW_STATUS[g.status] || [g.status])[0]}</StatusBadge>
            </button>
          ))}
        </nav>
        {gw && <GatewayEditor key={gw.key + (gw.config ? gw.config.updatedAt : '')} gw={gw} onChanged={(text, tone = 'ok') => { setMsg(text ? { tone, text } : null); reload(); }} />}
      </div>
    </div>
  );
}

function GatewayEditor({ gw, onChanged }) {
  const cfg = gw.config || { mode: gw.modes[0], publicConfig: {}, secretFields: [] };
  const [mode, setMode] = useState(cfg.mode);
  const [pub, setPub] = useState(() => ({ ...cfg.publicConfig }));
  const [sec, setSec] = useState({}); // name → new value | null (clear); absent = keep
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [test, setTest] = useState(cfg.lastTest);
  const dirty = mode !== cfg.mode || JSON.stringify(pub) !== JSON.stringify(cfg.publicConfig || {}) || Object.keys(sec).length > 0;

  const run = async (what, fn) => { setBusy(what); setErr(null); try { await fn(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(null); } };
  const save = () => run('save', async () => {
    const secrets = Object.fromEntries(Object.entries(sec).filter(([, v]) => v === null || (typeof v === 'string' && v.trim())));
    const r = await adminApi.put(`/payment-gateways/${gw.key}`, { mode, publicConfig: pub, secrets });
    setSec({});
    onChanged(r.deactivated ? 'Պահպանված է։ Համակարգը ապաակտիվացվեց, քանի որ կարգավորումները այլևս ամբողջական չեն։' : 'Կարգավորումները պահպանված են (գաղտնի տվյալները՝ գաղտնագրված)։ Անցկացրեք կապի ստուգում։', r.deactivated ? 'warn' : 'ok');
  });
  const testConn = () => run('test', async () => { const r = await adminApi.post(`/payment-gateways/${gw.key}/test`, {}); setTest({ ...r, at: new Date().toISOString() }); onChanged(null); });
  const activate = (on) => run('activate', async () => {
    await adminApi.post(`/payment-gateways/${gw.key}/${on ? 'activate' : 'deactivate'}`, {});
    onChanged(on ? `${gw.label}-ը ակտիվացված է քարտային վճարումների համար։` : `${gw.label}-ը ապաակտիվացված է։`);
  });

  return (
    <section className={s.editor} data-testid={`gw-editor-${gw.key}`}>
      <header className={s.editorHead}>
        <div><h2>{gw.label}</h2><p className="muted">{gw.description}</p></div>
        {gw.config && gw.config.isActive && <StatusBadge status="active" tone="success">Ակտիվ</StatusBadge>}
      </header>
      {!gw.implemented && (
        <Alert tone="warn">
          Այս բանկի ադապտերը դեռ իրականացված չէ, քանի որ բանկի պաշտոնական API փաստաթղթերը հասանելի չեն եղել։ Կարող եք հիմա պահպանել տվյալները (գաղտնագրված), բայց ակտիվացումը հնարավոր կլինի միայն ադապտերի իրականացումից և բանկի թեստային միջավայրում ստուգումից հետո։
        </Alert>
      )}
      <div className={s.modeRow} role="radiogroup" aria-label="Mode">
        <span>Ռեժիմ</span>
        {['test', 'production'].map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} data-active={mode === m} disabled={!gw.modes.includes(m)} onClick={() => setMode(m)} data-testid={`mode-${m}`}>
            {m === 'test' ? 'Թեստային' : 'Production (իրական վճարումներ)'}
          </button>
        ))}
      </div>
      <div className={a.formGrid}>
        {gw.fields.map((f) => {
          if (!f.secret) {
            return <Input key={f.name} label={`${f.label}${f.required ? ' *' : ''}`} value={pub[f.name] || ''} onChange={(e) => setPub({ ...pub, [f.name]: e.target.value })}
              placeholder={f.help || ''} autoComplete="off" spellCheck={false} data-testid={`field-${f.name}`} />;
          }
          const saved = (cfg.secretFields || []).includes(f.name);
          const cleared = sec[f.name] === null;
          return (
            <div key={f.name} className={s.secret}>
              <Input label={`${f.label}${f.required ? ' *' : ''} · գաղտնի`} type="password" value={typeof sec[f.name] === 'string' ? sec[f.name] : ''}
                onChange={(e) => setSec({ ...sec, [f.name]: e.target.value })} autoComplete="new-password" spellCheck={false}
                placeholder={cleared ? 'Կջնջվի պահպանելիս' : saved ? 'Պահպանված է •••••••• (մուտքագրեք՝ փոխելու համար)' : (f.help || 'Մուտքագրեք')} data-testid={`secret-${f.name}`} />
              <div className={s.secretMeta}>
                <span data-saved={saved && !cleared}>{cleared ? 'Կջնջվի' : saved ? '✓ Պահպանված (գաղտնագրված)' : 'Սահմանված չէ'}</span>
                {saved && !cleared && <button type="button" onClick={() => setSec({ ...sec, [f.name]: null })}>Մաքրել</button>}
                {cleared && <button type="button" onClick={() => { const n = { ...sec }; delete n[f.name]; setSec(n); }}>Չեղարկել</button>}
              </div>
            </div>
          );
        })}
      </div>
      {gw.missing.length > 0 && gw.config && <p className={s.note}>Պարտադիր դաշտեր, որոնք լրացված չեն՝ {gw.missing.join(', ')}</p>}
      {err && <Alert>{err}</Alert>}
      {test && (
        <div className={s.test} data-ok={!!test.ok} data-testid="gw-test-result">
          <strong>{test.ok ? '✓ Կապը հաջողվեց' : '✕ Կապը չհաջողվեց'}</strong> <span>{test.message}</span>
          {test.at && <small>{fmt.date(test.at)}</small>}
        </div>
      )}
      <div className={s.actions}>
        <Button onClick={save} loading={busy === 'save'} disabled={!dirty || !!busy} data-testid="gw-save">Պահպանել</Button>
        <Button variant="secondary" onClick={testConn} loading={busy === 'test'} disabled={!gw.config || dirty || !!busy || !gw.supportsConnectivityTest} data-testid="gw-test">Ստուգել կապը</Button>
        {gw.config && gw.config.isActive
          ? <Button variant="secondary" onClick={() => activate(false)} loading={busy === 'activate'} disabled={!!busy} data-testid="gw-deactivate">Ապաակտիվացնել</Button>
          : <Button variant="secondary" onClick={() => activate(true)} loading={busy === 'activate'} disabled={!!busy || dirty || !gw.implemented || !(test && test.ok)} data-testid="gw-activate">Ակտիվացնել</Button>}
      </div>
      {dirty && <p className={s.note}>Կան չպահպանված փոփոխություններ։ Պահպանելուց հետո անհրաժեշտ է նորից ստուգել կապը։</p>}
    </section>
  );
}

/** Credentials of a non-card method (Idram): same encrypted storage, no activation step (the toggle above enables it). */
function WalletEditor({ w, onChanged }) {
  const cfg = w.config || { publicConfig: {}, secretFields: [] };
  const [pub, setPub] = useState(() => ({ ...cfg.publicConfig }));
  const [sec, setSec] = useState({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const dirty = JSON.stringify(pub) !== JSON.stringify(cfg.publicConfig || {}) || Object.values(sec).some((v) => v === null || (v && v.trim()));
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const secrets = Object.fromEntries(Object.entries(sec).filter(([, v]) => v === null || (typeof v === 'string' && v.trim())));
      await adminApi.put(`/payment-gateways/${w.key}`, { mode: w.modes[0], publicConfig: pub, secrets });
      setSec({}); onChanged(`${w.label}-ի տվյալները պահպանված են (գաղտնագրված)։`);
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className={s.wallet} data-testid={`wallet-${w.key}`}>
      <div className={a.formGrid}>
        {w.fields.map((f) => (f.secret ? (
          <div key={f.name} className={s.secret}>
            <Input label={`${f.label}${f.required ? ' *' : ''} · գաղտնի`} type="password" autoComplete="new-password" value={typeof sec[f.name] === 'string' ? sec[f.name] : ''}
              onChange={(e) => setSec({ ...sec, [f.name]: e.target.value })} data-testid={`wallet-secret-${f.name}`}
              placeholder={(cfg.secretFields || []).includes(f.name) ? 'Պահպանված է •••••••• (մուտքագրեք՝ փոխելու համար)' : 'Մուտքագրեք'} />
            <div className={s.secretMeta}><span data-saved={(cfg.secretFields || []).includes(f.name)}>{(cfg.secretFields || []).includes(f.name) ? '✓ Պահպանված (գաղտնագրված)' : 'Սահմանված չէ'}</span></div>
          </div>
        ) : (
          <Input key={f.name} label={`${f.label}${f.required ? ' *' : ''}`} value={pub[f.name] || ''} onChange={(e) => setPub({ ...pub, [f.name]: e.target.value })} autoComplete="off" data-testid={`wallet-field-${f.name}`} />
        )))}
      </div>
      {err && <Alert>{err}</Alert>}
      <div className={s.actions}><Button variant="secondary" onClick={save} loading={busy} disabled={!dirty || busy} data-testid="wallet-save">Պահպանել Idram-ի տվյալները</Button></div>
    </div>
  );
}

/* ================================================================== Payment transactions */
const PROVIDERS = [['', 'Բոլոր եղանակները'], ['card_gateway', 'Բանկային քարտ'], ['idram', 'Idram'], ['cod', 'Ստանալիս']];

export function PaymentTransactions() {
  const [f, setF] = useState({ q: '', provider: '', status: '', date_from: '', date_to: '', page: 1 });
  const [qInput, setQInput] = useState('');
  const [open, setOpen] = useState(null);
  const query = useMemo(() => Object.fromEntries(Object.entries({ ...f, page_size: 20 }).filter(([, v]) => v !== '' && v != null)), [f]);
  const key = `admin:payments-tx:${JSON.stringify(query)}`;
  const { data, error, refetch } = useApi(key, () => adminApi.get('/payments', query), { staleMs: 0 });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v, page: k === 'page' ? v : 1 }));

  return (
    <div data-testid="payment-transactions">
      <AdminHead title="Վճարային գործարքներ" />
      {data && (
        <div className={s.chips}>
          <button type="button" data-active={!f.status} onClick={() => set('status', '')}>Բոլորը</button>
          {Object.entries(PAY_STATUS).map(([k, [label]]) => (
            <button key={k} type="button" data-active={f.status === k} onClick={() => set('status', k)}>{label} <b>{data.counts[k] || 0}</b></button>
          ))}
        </div>
      )}
      <form className={a.tools} onSubmit={(e) => { e.preventDefault(); set('q', qInput.trim()); }}>
        <input value={qInput} onChange={(e) => setQInput(e.target.value)} placeholder="Պատվեր, գործարքի ID, հաճախորդի էլ. փոստ" aria-label="Search" style={{ minWidth: 300 }} data-testid="tx-search" />
        <select value={f.provider} onChange={(e) => set('provider', e.target.value)} aria-label="Provider">{PROVIDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className={a.toolLabel}>Սկսած<input type="date" value={f.date_from} onChange={(e) => set('date_from', e.target.value)} /></label>
        <label className={a.toolLabel}>Մինչև<input type="date" value={f.date_to} onChange={(e) => set('date_to', e.target.value)} /></label>
        <button type="submit" className={s.searchBtn}>Որոնել</button>
      </form>
      {error && <ErrorState error={error} onRetry={refetch} />}
      {!data && !error && <LoadingState />}
      {data && (
        <>
          <table className={a.table}>
            <thead><tr><th>Ամսաթիվ</th><th>Պատվեր</th><th>Հաճախորդ</th><th>Եղանակ</th><th>Գումար</th><th>Կարգավիճակ</th><th>Բանկի պատասխանը</th></tr></thead>
            <tbody>
              {data.items.length === 0 && <tr><td colSpan={7} className={a.muted} style={{ textAlign: 'center' }}>Գործարքներ չկան</td></tr>}
              {data.items.map((r) => (
                <tr key={r.id} data-click="true" onClick={() => setOpen(r.id)} data-testid="tx-row" data-ref={r.payment_ref}>
                  <td>{fmt.date(r.created_at)}</td>
                  <td>{r.order_number}</td>
                  <td>{r.email}</td>
                  <td>{r.provider === 'card_gateway' ? `Քարտ · ${r.gateway || '—'}${r.gateway_mode === 'test' ? ' (թեստ)' : ''}` : r.provider}</td>
                  <td>{fmt.amd(r.amount_amd)}</td>
                  <td><PayStatus v={r.status} /></td>
                  <td>{r.verified_status ? `${r.verified_status} · ${fmt.date(r.verified_at)}` : (r.last_verify_error ? <span className={s.err}>Սխալ</span> : '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className={s.pager}>
            <span className="muted">Ընդամենը՝ {data.total}</span>
            <button type="button" disabled={data.page <= 1} onClick={() => set('page', data.page - 1)}>‹</button>
            <span>{data.page} / {data.totalPages}</span>
            <button type="button" disabled={data.page >= data.totalPages} onClick={() => set('page', data.page + 1)}>›</button>
          </div>
        </>
      )}
      {open && <TransactionDetail id={open} onClose={() => { setOpen(null); refetch(); }} />}
    </div>
  );
}

function TransactionDetail({ id, onClose }) {
  const { can } = useAuth();
  const { data, error, refetch } = useApi(`admin:payment:${id}`, () => adminApi.get(`/payments/${id}`), { staleMs: 0 });
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState(null);
  const [refund, setRefund] = useState({ amount: '', reason: '' });
  const verify = async () => {
    setBusy('verify'); setMsg(null);
    try {
      const r = await adminApi.post(`/payments/${id}/verify`, {});
      setMsg(r.uncertain ? { tone: 'warn', text: 'Բանկը չպատասխանեց կամ վերադարձրեց սխալ։ Կարգավիճակը չի փոխվել, ստուգումը կկրկնվի ավտոմատ։' }
        : r.mismatch ? { tone: 'error', text: 'Բանկի նշած գումարը չի համընկնում․ վճարումը չի հաստատվել, պատվերը փոխանցվել է ձեռքով ստուգման։' }
          : { tone: 'ok', text: `Բանկի կարգավիճակը՝ ${r.bankStatus || r.status}։ ${r.changed ? 'Գործարքը թարմացվել է։' : 'Փոփոխություն չկա։'}` });
      refetch();
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(null); }
  };
  const doRefund = async () => {
    if (!window.confirm('Վերադարձնե՞լ գումարը հաճախորդին բանկի միջոցով։')) return;
    setBusy('refund'); setMsg(null);
    try {
      const body = { reason: refund.reason || undefined };
      if (refund.amount) body.amount = Number(refund.amount);
      const r = await adminApi.post(`/payments/${id}/refund`, body);
      setMsg(r.refund.status === 'succeeded' ? { tone: 'ok', text: 'Բանկը հաստատեց վերադարձը։' } : { tone: 'warn', text: 'Վերադարձը ուղարկված է, բայց բանկը դեռ չի հաստատել։' });
      setRefund({ amount: '', reason: '' }); refetch();
    } catch (e) { setMsg({ tone: 'error', text: errMsg(e) }); } finally { setBusy(null); }
  };

  return (
    <Modal open wide onClose={onClose} title="Գործարքի մանրամասներ">
      <div className={s.detail} data-testid="tx-detail">
        {error && <ErrorState error={error} onRetry={refetch} />}
        {!data && !error && <LoadingState />}
        {data && (() => {
          const p = data.payment;
          const card = p.provider === 'card_gateway';
          const refundable = card && ['paid', 'partially_refunded'].includes(p.status) && can('payments.manage');
          return (
            <>
              <div className={s.detailTop}>
                <div><small>{p.order_number} · #{p.id}</small><h3>{fmt.amd(p.amount_amd)} <PayStatus v={p.status} /></h3></div>
                {card && <Button variant="secondary" onClick={verify} loading={busy === 'verify'} disabled={!!busy} data-testid="tx-verify">Ստուգել բանկում</Button>}
              </div>
              {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
              <dl className={s.dl}>
                <dt>Գործարքի ID (մեր)</dt><dd><code>{p.payment_ref}</code></dd>
                <dt>Բանկի գործարքի ID</dt><dd>{p.provider_payment_id || '—'}</dd>
                <dt>Համակարգ</dt><dd>{card ? `${p.gateway || '—'} · ${p.gateway_mode === 'production' ? 'Production' : 'Թեստ'}` : p.provider}</dd>
                <dt>Հաճախորդ</dt><dd>{p.email}</dd>
                <dt>Պատվերի կարգավիճակ</dt><dd>{fmt.status(p.order_status)} · վճարում՝ {p.order_payment_status}</dd>
                <dt>Քարտ</dt><dd>{p.card_last4 ? `•••• ${p.card_last4}` : '—'}</dd>
                <dt>Վերջին ստուգումը</dt><dd>{p.verified_at ? `${fmt.date(p.verified_at)} · բանկ՝ ${p.verified_status}` : '—'} · փորձեր՝ {p.verify_attempts}</dd>
                <dt>Վերադարձված</dt><dd>{fmt.amd(p.refunded_amd)}</dd>
                {(p.failure_code || p.last_verify_error) && <><dt>Սխալ</dt><dd className={s.err}>{[p.failure_code, p.last_verify_error].filter(Boolean).join(' · ')}</dd></>}
              </dl>
              {card && (
                <>
                  <h4>Բանկի ստուգված պատասխանը</h4>
                  {p.provider_response ? <pre className={s.json}>{JSON.stringify(p.provider_response, null, 2)}</pre> : <p className="muted">Դեռ ստուգված չէ։</p>}
                </>
              )}
              <h4>Կարգավիճակների պատմություն</h4>
              <ol className={s.timeline}>
                {data.history.map((h, i) => <li key={i}><PayStatus v={h.to_status} /> <span className="muted">{fmt.date(h.created_at)} · {h.source}{h.note ? ` · ${h.note}` : ''}</span></li>)}
              </ol>
              <h4>Իրադարձություններ (բանկ / համակարգ)</h4>
              <table className={a.table}>
                <thead><tr><th>Ժամ</th><th>Տեսակ</th><th>Ստորագրություն</th><th>Արդյունք</th><th>Տվյալներ (առանց զգայուն տվյալների)</th></tr></thead>
                <tbody>
                  {data.events.length === 0 && <tr><td colSpan={5} className="muted">—</td></tr>}
                  {data.events.map((e) => (
                    <tr key={e.id}><td>{fmt.date(e.received_at)}</td><td>{e.event_type}</td><td>{e.signature_valid ? '✓' : <span className={s.err}>✕ անվավեր</span>}</td><td>{e.processing_result}</td>
                      <td><code className={s.small}>{JSON.stringify(e.payload_redacted)}</code></td></tr>
                  ))}
                </tbody>
              </table>
              {(data.refunds.length > 0 || refundable) && <h4>Վերադարձներ</h4>}
              {data.refunds.map((r) => <p key={r.id} className={s.refundRow}>{fmt.amd(r.amount_amd)} · {r.status} · {fmt.date(r.created_at)}{r.provider_refund_id ? ` · ${r.provider_refund_id}` : ''}{r.failure_message ? ` · ${r.failure_message}` : ''}</p>)}
              {refundable && (
                <div className={s.refund}>
                  <Input label={`Գումար (առավելագույնը ${p.amount_amd - p.refunded_amd} ֏, դատարկ՝ ամբողջը)`} type="number" min="1" value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} data-testid="refund-amount" />
                  <Input label="Պատճառ" value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} />
                  <Button variant="secondary" onClick={doRefund} loading={busy === 'refund'} disabled={!!busy} data-testid="refund-submit">Վերադարձնել բանկի միջոցով</Button>
                </div>
              )}
              {data.audit.length > 0 && (
                <>
                  <h4>Ադմինիստրատորի գործողություններ</h4>
                  <ul className={s.timeline}>{data.audit.map((x, i) => <li key={i}>{x.action} <span className="muted">{fmt.date(x.created_at)} · {x.actor || '—'}</span></li>)}</ul>
                </>
              )}
              <p className={s.note}>Առցանց վճարումը «վճարված» է նշվում միայն բանկի կողմից ստուգված կարգավիճակով․ ձեռքով նշելու հնարավորություն չկա։</p>
            </>
          );
        })()}
      </div>
    </Modal>
  );
}

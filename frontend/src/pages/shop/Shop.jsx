/** 12 Shop All Perfumes / 13 Gift Unlocked — query state lives in the URL so results are shareable and back-button safe. */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import s from './shop.module.css';
import FilterPanel from './FilterPanel';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import ProductCard from '../../components/product/ProductCard';
import GiftProgressBanner from '../../components/cart/GiftProgressBanner';
import { Pill, Select, Icon, Button, Drawer, LoadingState, ErrorState, EmptyState, Pagination } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { catalogApi } from '../../services/endpoints';
import { useCart } from '../../store/CartContext';
import { useI18n } from '../../i18n';

const LIST_KEYS = ['collection', 'category', 'gender', 'family', 'intensity', 'notes'];
const SORTS = ['newest', 'price_asc', 'price_desc', 'bestseller', 'name'];

function readFilters(params) {
  const f = Object.fromEntries(LIST_KEYS.map((k) => [k, (params.get(k) || '').split(',').filter(Boolean)]));
  f.price = [params.get('price_min') ? Number(params.get('price_min')) : undefined, params.get('price_max') ? Number(params.get('price_max')) : undefined];
  return f;
}

export default function Shop() {
  const { t, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const { cart } = useCart();
  const [drawer, setDrawer] = useState(false);
  const [q, setQ] = useState(params.get('q') || '');
  // Keep the search box in step with the URL (Clear filters, back / forward, links).
  const urlQ = params.get('q') || '';
  useEffect(() => { setQ(urlQ); }, [urlQ]);
  const filters = useMemo(() => readFilters(params), [params]);
  const tag = params.get('tag') || '';
  const sort = params.get('sort') || 'newest';
  const page = Number(params.get('page') || 1);
  const query = Object.fromEntries([...params.entries()]);
  const key = `products:${locale}:${params.toString()}`;
  const { data, error, refetch } = useApi(key, () => catalogApi.products({ page_size: 9, ...query }));
  const { data: facets } = useApi(`filters:${locale}`, () => catalogApi.filters(), { staleMs: 300_000 });

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => { if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) next.delete(k); else next.set(k, Array.isArray(v) ? v.join(',') : String(v)); });
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  };
  const applyFilters = (f) => update({ ...Object.fromEntries(LIST_KEYS.map((k) => [k, f[k]])), price_min: f.price[0], price_max: f.price[1] });

  const panel = facets && <FilterPanel facets={facets} value={filters} onChange={applyFilters} />;

  return (
    <>
      <Seo title={t('shop.title')} />
      <PageTitle eyebrow={t('shop.eyebrow')} title={t('shop.title')} text={t('shop.subtitle') !== 'shop.subtitle' ? t('shop.subtitle') : undefined} />
      <div className={`container ${s.wrap}`}>
        <div className={s.toolbar}>
          <form className={s.search} role="search" onSubmit={(e) => { e.preventDefault(); update({ q: q.trim() }); }}>
            <Icon name="search" />
            <input type="search" value={q} placeholder={t('shop.search')} aria-label={t('shop.search')}
              onChange={(e) => { setQ(e.target.value); if (!e.target.value.trim() && urlQ) update({ q: '' }); }} />
          </form>
          <div className={s.pills} role="group">
            {/* "All" also applies what is in the search box, so an emptied box shows the whole catalog. */}
            <Pill active={!tag} onClick={() => update({ tag: '', q: q.trim() })}>{t('shop.all')}</Pill>
            <Pill active={tag === 'new'} onClick={() => update({ tag: 'new' })}>{t('shop.new')}</Pill>
            <Pill active={tag === 'bestseller'} onClick={() => update({ tag: 'bestseller' })}>{t('shop.bestseller')}</Pill>
          </div>
          <Button variant="secondary" size="sm" className={s.filterBtn} onClick={() => setDrawer(true)}><Icon name="filter" /> {t('filter.title')}</Button>
          <div className={s.sort}>
            <Select value={sort} onChange={(e) => update({ sort: e.target.value })} aria-label={t('shop.sort.newest')}
              options={SORTS.map((k) => ({ value: k, label: t(`shop.sort.${k}`) }))} />
          </div>
        </div>
        <div className={s.banner}><GiftProgressBanner cart={cart} showOffer /></div>
        <div className={s.body}>
          <aside className={s.sidebar} aria-label={t('filter.title')}>{panel}</aside>
          <section aria-live="polite">
            {error && <ErrorState error={error} onRetry={refetch} />}
            {!data && !error && <LoadingState />}
            {data && data.items.length === 0 && <EmptyState title={t('shop.empty')} action={<Button variant="secondary" onClick={() => setParams(new URLSearchParams())}>{t('filter.clear')}</Button>} />}
            {data && data.items.length > 0 && (
              <>
                <div className={s.grid}>{data.items.map((p, i) => <ProductCard key={p.id} product={p} index={i} cols={3} />)}</div>
                <Pagination page={page} totalPages={data.totalPages} onChange={(p) => update({ page: p })} />
              </>
            )}
          </section>
        </div>
      </div>
      <Drawer open={drawer} onClose={() => setDrawer(false)} side="left" label={t('filter.title')} belowHeader>
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div className={s.drawerBody}><h2 style={{ fontSize: 22, marginBottom: 24 }}>{t('filter.title')}</h2>{panel}</div>
          <div className={s.drawerFoot}>
            <Button variant="secondary" onClick={() => { setParams(new URLSearchParams(tag ? { tag } : {})); setDrawer(false); }}>{t('filter.clear')}</Button>
            <Button onClick={() => setDrawer(false)}>{t('filter.apply')}</Button>
          </div>
        </div>
      </Drawer>
    </>
  );
}

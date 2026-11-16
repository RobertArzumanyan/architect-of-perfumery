/** 05 New Collections (three tiles fed by the collections table) and 06 Featured Perfumes (four product cards). */
import { Link } from 'react-router-dom';
import { Section, Plate, Bottle, Txt, CmsLink, s, cx, at } from './shared';
import { canvas } from './layout';
import Box from './Box';
import { PLATES, COLLECTION_TILES } from './plates';
import ProductCard from '../../components/product/ProductCard';
import { useI18n } from '../../i18n';

const TILE = {
  d: [[72, 240, 640, 520], [736, 240, 312, 520], [1072, 240, 296, 520]],
  m: [[20, 136, 350, 420], [20, 604, 167, 300], [203, 604, 167, 300]],
  name: { d: [[72, 774], [736, 774], [1072, 774]], m: [[20, 568], [20, 916], [203, 916]] },
  bottle: {
    regular: [[250, 370, 283, 340], [801, 310, 182, 400], [1138, 310, 165, 400]],
    christmas: [[250, 390, 283, 340], [801, 330, 182, 400], [1138, 330, 165, 400]],
    m: [[87, 272, 216, 260], [51, 650, 105, 230], [239, 650, 95, 230]],
  },
  colors: ['#e4d7c3', '#1f3d2f', '#f7f5f0'],
};

export function NewCollections({ section, christmas }) {
  const { href } = useI18n();
  const c = section.content;
  const cols = (section.data && section.data.collections) || [];
  return (
    <Section bg="#fff" label={c.title}>
      <div {...canvas(880, 1000)}>
        <Txt c={c} k="eyebrow" d={[72, 128]} m={[20, 48]} className={cx(s.eyebrow, christmas ? s.cWine : s.cAccent)} />
        <Txt c={c} k="title" as="h2" d={[72, 158]} m={[20, 76]} f={[40, 45]} mf={[28, 31]} className={s.cInk} />
        <CmsLink link={c.link} pos={{ d: [1258, 178] }} className={cx(s.link, christmas ? s.cWine : s.cGreen)} />
        {cols.slice(0, 3).map((col, i) => {
          const to = href(`/shop?collection=${encodeURIComponent(col.slug)}`);
          return (
            <div key={col.slug}>
              <Box as={Link} to={to} d={TILE.d[i]} m={TILE.m[i]} bg={christmas ? undefined : TILE.colors[i]}
                aria-label={col.name}>
                {christmas && (
                  <picture aria-hidden="true">
                    <source media="(max-width: 1023px)" srcSet={COLLECTION_TILES[i][1]} />
                    <img src={COLLECTION_TILES[i][0]} alt="" className={s.cover} style={{ width: '100%', height: '100%' }} />
                  </picture>
                )}
              </Box>
              <Bottle src={col.imageUrl} d={TILE.bottle[christmas ? 'christmas' : 'regular'][i]} m={TILE.bottle.m[i]} />
              <Link to={to} {...at({ d: TILE.name.d[i], m: TILE.name.m[i], f: [20, 22], mf: [16, 18], className: cx(s.cInk, s.colName) })}>{col.name}</Link>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

export function Featured({ section, christmas }) {
  const c = section.content;
  const products = (section.data && section.data.products) || [];
  return (
    <Section bg={christmas ? '#f7eedb' : '#f7f5f0'} label={c.title}>
      <div {...canvas(christmas ? 800 : 780, 1000)}>
        {christmas && <Plate desktop={PLATES.featured[0]} />}
        {christmas && <Box m={[0, 0, 390, 1000]} bg="#fbf6ea" />}
        <Txt c={c} k="title" as="h2" d={['c', 56]} m={['c', 44]} f={[40, 45]} mf={[26, 29]} className={christmas ? s.cWine : s.cInk} />
        <div {...at({ d: [72, christmas ? 149 : 150], m: [20, 110], className: s.grid4 })}>
          {products.slice(0, 4).map((p, i) => <ProductCard key={p.id} product={p} index={i} cols={4} variant="feature" />)}
        </div>
      </div>
    </Section>
  );
}

/** Generic CMS page (10 Maison, 11 Architect, 19 IAAPF, 20 Arsenyan, 60–65 policies). The slug comes from the route. */
import { useLocation } from 'react-router-dom';
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import { LoadingState, ErrorState } from '../../components/ui';
import { useApi } from '../../hooks/useApi';
import { useContentTree } from '../../cms/SiteContent';
import { publicApi } from '../../services/endpoints';
import { useI18n, stripLocale } from '../../i18n';
import { TEMPLATES, Policy } from './templates';
import NotFound from '../NotFound';
import { formatDate } from '../../utils/format';
import Maison from './canvas/Maison';
import Architect from './canvas/Architect';
import { Iaapf, Arsenyan } from './canvas/Partners';

/** Pages rebuilt on the Figma canvas (pixel layout); the others still use the generic templates. */
const CANVAS = { maison: Maison, architect: Architect, iaapf: Iaapf, arsenyan: Arsenyan };

export default function ContentPage({ slug: fixedSlug, children }) {
  const { locale, t } = useI18n();
  const { pathname } = useLocation();
  const slug = fixedSlug || stripLocale(pathname).replace(/^\//, '');
  const { data: raw, error, refetch } = useApi(`page:${slug}:${locale}`, () => publicApi.page(slug));
  // Website-editor overrides: page.<slug>.title / .seoTitle / .body.<path>
  const page = useContentTree(raw, `page.${slug}`);
  if (error && error.status === 404) return <NotFound />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!page) return <LoadingState />;
  const b = page.body || {};
  const hero = b.hero || {};
  const render = TEMPLATES[page.template];
  const Canvas = CANVAS[page.template];
  if (Canvas) return (<><Seo title={page.seoTitle || page.title} description={page.seoDescription} /><div className="cms-contents" data-cms-section={`page.${slug}`}><Canvas body={b} /></div>{children}</>);
  return (
    <>
      <Seo title={page.seoTitle || page.title} description={page.seoDescription} />
      {page.template === 'policy'
        ? <PageTitle eyebrow={t('footer.policies')} title={page.title} meta={t('policy.updated', { date: formatDate(page.updatedAt) })} />
        : <PageTitle eyebrow={hero.eyebrow} title={hero.title || page.title} text={hero.text} />}
      {page.template === 'policy' ? <Policy body={b} /> : render ? render(b) : null}
      {children}
    </>
  );
}

import HomeSections from '../sections/home';
import { useMemo } from 'react';
import { useApi } from '../hooks/useApi';
import { useContentTree, useSiteContent } from '../cms/SiteContent';
import { publicApi } from '../services/endpoints';
import { useI18n } from '../i18n';
import { useTheme } from '../store/ThemeContext';
import { LoadingState, ErrorState } from '../components/ui';
import Seo from '../components/layout/Seo';

export default function Home() {
  const { locale, t } = useI18n();
  const { theme } = useTheme();
  const editor = useSiteContent()?.editor;
  // In the website-editor preview the previewed theme may differ from the live one.
  const { data, error, refetch } = useApi(`homepage:${locale}:${theme}`, () => publicApi.homepage(editor ? theme : undefined));
  // Website-editor text overrides for section content: home.<theme>.<section>.<field>
  const byKey = useMemo(() => (data ? Object.fromEntries(data.sections.map((x) => [x.key, x.content || {}])) : null), [data]);
  const edited = useContentTree(byKey, `home.${data ? data.theme : theme}`);
  const sections = useMemo(() => (data ? data.sections.map((x) => ({ ...x, content: (edited && edited[x.key]) || x.content })) : []), [data, edited]);
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <Seo title={t('nav.home')} />
      <HomeSections sections={sections} christmas={data.theme === 'christmas'} />
    </>
  );
}

import HomeSections from '../sections/home';
import { useApi } from '../hooks/useApi';
import { publicApi } from '../services/endpoints';
import { useI18n } from '../i18n';
import { useTheme } from '../store/ThemeContext';
import { LoadingState, ErrorState } from '../components/ui';
import Seo from '../components/layout/Seo';

export default function Home() {
  const { locale, t } = useI18n();
  const { theme } = useTheme();
  const { data, error, refetch } = useApi(`homepage:${locale}:${theme}`, () => publicApi.homepage());
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (!data) return <LoadingState />;
  return (
    <>
      <Seo title={t('nav.home')} />
      <HomeSections sections={data.sections} christmas={data.theme === 'christmas'} />
    </>
  );
}

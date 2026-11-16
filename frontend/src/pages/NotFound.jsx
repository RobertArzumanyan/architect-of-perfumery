import Seo from '../components/layout/Seo';
import { Button, EmptyState } from '../components/ui';
import { useI18n } from '../i18n';

export default function NotFound() {
  const { t, href } = useI18n();
  return (
    <div className="container" style={{ padding: '120px 0' }}>
      <Seo title={t('notFound.title')} />
      <EmptyState title={t('notFound.title')} text={t('notFound.text')} action={<Button to={href('/')}>{t('booking.backToSite')}</Button>} />
    </div>
  );
}

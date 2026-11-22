/** 15–18 Booking page: page title + the shared booking section (also used on the Laboratory page). */
import PageTitle from '../../components/layout/PageTitle';
import Seo from '../../components/layout/Seo';
import BookingSection from './BookingSection';
import { useApi } from '../../hooks/useApi';
import { bookingApi } from '../../services/endpoints';
import { useI18n } from '../../i18n';

export default function Booking() {
  const { t } = useI18n();
  const { data: services } = useApi('booking:services', () => bookingApi.services());
  const service = services && services.items && services.items[0];
  const duration = (service && service.duration_min) || 90;
  return (
    <>
      <Seo title={t('booking.pageTitle')} />
      <PageTitle eyebrow={t('booking.eyebrow')} title={t('booking.pageTitle')} text={t('booking.pageText', { duration })} />
      <BookingSection />
    </>
  );
}

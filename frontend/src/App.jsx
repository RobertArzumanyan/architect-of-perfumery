/** Provider order: router → theme (needs location for re-checks) → website-editor content → i18n → auth → cart. */
import { ThemeProvider, useTheme } from './store/ThemeContext';
import { I18nProvider } from './i18n';
import { SiteContentProvider } from './cms/SiteContent';
import ContentEffects from './cms/ContentEffects';
import { AuthProvider } from './store/AuthContext';
import { CartProvider } from './store/CartContext';
import AppRoutes from './routes/AppRoutes';
import { isDesktop } from './desktop/desktop';
import DesktopBridge from './desktop/DesktopBridge';

function WithI18n({ children }) {
  const { theme } = useTheme();
  return <I18nProvider theme={theme}>{children}</I18nProvider>;
}

export default function App() {
  return (
    <ThemeProvider>
      <SiteContentProvider>
        <WithI18n>
          <AuthProvider>
            <CartProvider>
              <ContentEffects />
              <AppRoutes />
              {isDesktop && <DesktopBridge />}
            </CartProvider>
          </AuthProvider>
        </WithI18n>
      </SiteContentProvider>
    </ThemeProvider>
  );
}

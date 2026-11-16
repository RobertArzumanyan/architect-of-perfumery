/** Provider order: router → theme (needs location for re-checks) → i18n → auth → cart. */
import { ThemeProvider, useTheme } from './store/ThemeContext';
import { I18nProvider } from './i18n';
import { AuthProvider } from './store/AuthContext';
import { CartProvider } from './store/CartContext';
import AppRoutes from './routes/AppRoutes';

function WithI18n({ children }) {
  const { theme } = useTheme();
  return <I18nProvider theme={theme}>{children}</I18nProvider>;
}

export default function App() {
  return (
    <ThemeProvider>
      <WithI18n>
        <AuthProvider>
          <CartProvider>
            <AppRoutes />
          </CartProvider>
        </AuthProvider>
      </WithI18n>
    </ThemeProvider>
  );
}

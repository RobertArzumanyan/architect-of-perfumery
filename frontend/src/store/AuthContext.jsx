import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi } from '../services/endpoints';
import { setCsrfToken } from '../services/http';
import { invalidate } from '../hooks/useApi';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ user: null, permissions: [], ready: false });

  const applySession = useCallback((r) => {
    setCsrfToken(r.csrfToken || null);
    setState({ user: r.user || null, permissions: r.permissions || [], ready: true });
  }, []);

  const refresh = useCallback(() => authApi.me().then(applySession).catch(() => setState((s) => ({ ...s, ready: true }))), [applySession]);
  useEffect(() => { refresh(); }, [refresh]);

  const login = async (body) => { await authApi.login(body); await refresh(); invalidate('cart'); };
  const register = async (body) => { await authApi.register(body); await refresh(); invalidate('cart'); };
  const logout = async () => { await authApi.logout().catch(() => {}); setCsrfToken(null); setState({ user: null, permissions: [], ready: true }); invalidate(''); };
  const can = (p) => state.permissions.includes(p);
  const isAdmin = state.permissions.length > 0;

  return <AuthContext.Provider value={{ ...state, login, register, logout, refresh, can, isAdmin }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

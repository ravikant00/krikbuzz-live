import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getMeApi, loginApi, signupApi } from '../api/authApi.js';
import { setUnauthorizedHandler } from '../api/axios.js';
import { AUTH_TOKEN_KEY, AUTH_USER_KEY } from '../utils/constants.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(AUTH_TOKEN_KEY));
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTH_USER_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [initializing, setInitializing] = useState(Boolean(localStorage.getItem(AUTH_TOKEN_KEY)));

  const clearSession = useCallback(() => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  const persistSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem(AUTH_TOKEN_KEY, nextToken);
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Verify persisted token on page reload
  useEffect(() => {
    let active = true;
    if (!token) {
      return undefined;
    }

    getMeApi()
      .then((data) => {
        if (!active) return;
        if (data?.user) {
          localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
          setUser(data.user);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err.status === 401) {
          clearSession();
        }
      })
      .finally(() => {
        if (active) setInitializing(false);
      });

    return () => {
      active = false;
    };
  }, [token, clearSession]);

  const login = useCallback(
    async ({ email, password }) => {
      const data = await loginApi({ email, password });
      persistSession(data.token, data.user);
      return data.user;
    },
    [persistSession]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      const data = await signupApi({ name, email, password });
      persistSession(data.token, data.user);
      return data.user;
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated: Boolean(token && user),
        isAdmin: user?.role === 'admin',
        initializing: token ? initializing : false,
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

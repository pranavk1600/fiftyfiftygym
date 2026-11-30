import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import {
  getTabId,
  getTabAuthToken,
  getTabAuthUser,
  setTabAuth,
  clearTabAuth,
  purgeSharedStorageTokens
} from '../shared/utils/tabSession';

const AuthContext = createContext(null);

const getInitialAuth = () => {
  if (typeof window === 'undefined') return { token: null, user: null };

  // Guarantee tab identifier is initialized
  getTabId();

  // Purge any lingering shared storage tokens from previous versions
  purgeSharedStorageTokens();

  const token = getTabAuthToken();
  const user = getTabAuthUser();

  return { token, user };
};

export const AuthProvider = ({ children }) => {
  const initial = getInitialAuth();
  const [user, setUser] = useState(initial.user);
  const [token, setToken] = useState(initial.token);
  const [tabId] = useState(getTabId);
  const [isLoading, setIsLoading] = useState(false);

  // Sync state on path navigation or tab reload
  useEffect(() => {
    purgeSharedStorageTokens();
    const currentToken = getTabAuthToken();
    const currentUser = getTabAuthUser();
    if (currentToken !== token) {
      setToken(currentToken);
      setUser(currentUser);
    }
    setIsLoading(false);
  }, [token]);

  const login = (userData, authToken) => {
    setTabAuth(userData, authToken);
    setUser(userData);
    setToken(authToken);
  };

  const logout = () => {
    clearTabAuth(user?.role);
    setUser(null);
    setToken(null);
  };

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      token,
      tabId,
      isAuthenticated: Boolean(token && user),
      isLoading,
      login,
      logout
    }),
    [user, token, tabId, isLoading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;

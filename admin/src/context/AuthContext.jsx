import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  ADMIN_TOKEN_KEY,
  loginAdmin,
  verifyAdminToken,
} from '../services/api';

const AuthContext = createContext(null);
const USER_KEY = 'oggames_admin_user';

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    // Clear legacy insecure client-only auth key if present
    localStorage.removeItem('admin_user');

    const checkSession = async () => {
      const token = localStorage.getItem(ADMIN_TOKEN_KEY);
      if (!token) {
        setUser(null);
        setAuthLoading(false);
        return;
      }

      try {
        const res = await verifyAdminToken();
        if (res?.success && res?.user) {
          setUser(res.user);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        } else {
          localStorage.removeItem(ADMIN_TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          setUser(null);
        }
      } catch {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    };

    checkSession();

    const handleUnauthorized = () => {
      setUser(null);
      setAuthLoading(false);
    };
    window.addEventListener('oggames-admin-unauthorized', handleUnauthorized);
    return () => window.removeEventListener('oggames-admin-unauthorized', handleUnauthorized);
  }, []);

  const login = async (email, password) => {
    const res = await loginAdmin(email, password);
    if (res?.success && res?.token && res?.user) {
      localStorage.setItem(ADMIN_TOKEN_KEY, res.token);
      localStorage.setItem(USER_KEY, JSON.stringify(res.user));
      setUser(res.user);
      return { success: true };
    }
    return { success: false, message: res?.message || 'Login failed.' };
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem('admin_user');
  };

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: Boolean(user), authLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

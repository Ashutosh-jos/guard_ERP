import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../api/axios';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user_info');
      if (!saved || saved === 'undefined' || saved === 'null') return null;
      return JSON.parse(saved);
    } catch (e) {
      console.error('Error parsing stored user:', e);
      try {
        localStorage.removeItem('user_info');
      } catch {}
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const res = await api.get('/api/auth/me');
      setUser(res.data);
      localStorage.setItem('user_info', JSON.stringify(res.data));
      return res.data;
    } catch (err) {
      throw err;
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (token) {
      refreshUser()
        .catch(() => {
          logout();
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (emailOrEmpId, password) => {
    const res = await api.post('/api/auth/login', {
      email_or_emp_id: emailOrEmpId,
      password,
    });
    const { access_token, user: userData } = res.data;
    localStorage.setItem('access_token', access_token);
    localStorage.setItem('user_info', JSON.stringify(userData));
    setUser(userData);
    setLoading(false);
    return userData;
  };

  const logout = () => {
    try {
      localStorage.removeItem('access_token');
      localStorage.removeItem('user_info');
    } catch {}
    setUser(null);
    setLoading(false);
    if (window.location.pathname !== '/login') {
      window.location.href = '/login';
    }
  };

  const isHOAdmin = user?.role === 'HO_ADMIN';
  const isBranchManager = user?.role === 'BRANCH_MANAGER';
  const isAccounts = user?.role === 'ACCOUNTS';

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        logout,
        refreshUser,
        isHOAdmin,
        isBranchManager,
        isAccounts,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// context/AuthContext.jsx
// Authentication context for managing user state

import { createContext, useContext, useState, useEffect } from 'react';
import { authAPI } from '../services/api';
import socketService from '../services/socket';

const AuthContext = createContext(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState(localStorage.getItem('token'));

  useEffect(() => {
    // Listen for storage changes (when another tab logs in/out)
    const handleStorageChange = (e) => {
      if (e.key === 'token' || e.key === 'user') {
        console.log('Storage changed in another tab, reloading auth state...');
        const newToken = localStorage.getItem('token');
        const newUser = localStorage.getItem('user');
        
        if (newToken && newUser) {
          setToken(newToken);
          setUser(JSON.parse(newUser));
          socketService.disconnect();
          socketService.connect(newToken);
        } else {
          // Logged out in another tab
          setToken(null);
          setUser(null);
          socketService.disconnect();
        }
      }
    };

    window.addEventListener('storage', handleStorageChange);
    
    return () => {
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  useEffect(() => {
    // Check if user is already logged in
    const initAuth = async () => {
      const savedToken = localStorage.getItem('token');
      const savedUser = localStorage.getItem('user');

      if (savedToken && savedUser) {
        setToken(savedToken);
        setUser(JSON.parse(savedUser));
        
        // Connect to WebSocket
        socketService.connect(savedToken);

        // Verify token is still valid
        try {
          const response = await authAPI.getCurrentUser();
          setUser(response.data.user);
          localStorage.setItem('user', JSON.stringify(response.data.user));
        } catch (error) {
          console.error('Token verification failed:', error);
          logout();
        }
      }
      setLoading(false);
    };

    initAuth();
  }, []);

  const login = async (credentials) => {
    console.log('AuthContext login called with:', credentials.username);
    try {
      console.log('Calling authAPI.login...');
      const response = await authAPI.login(credentials);
      console.log('Login API response:', response);
      const { user, access_token } = response.data;

      setUser(user);
      setToken(access_token);
      localStorage.setItem('token', access_token);
      localStorage.setItem('user', JSON.stringify(user));

      // Connect WebSocket
      try {
        console.log('Connecting to WebSocket...');
        socketService.connect(access_token);
        console.log('WebSocket connection initiated');
      } catch (socketError) {
        console.error('Socket connection error (non-fatal):', socketError);
      }

      console.log('Login successful, returning success');
      return { success: true, user };
    } catch (error) {
      console.error('Login error caught:', error);
      console.error('Error response:', error.response);
      const errorMessage = error.response?.data?.error || error.response?.data?.message || 'Login failed';
      console.log('Returning error:', errorMessage);
      return {
        success: false,
        error: errorMessage,
      };
    }
  };

  const register = async (userData) => {
    try {
      const response = await authAPI.register(userData);
      const { user, access_token } = response.data;

      setUser(user);
      setToken(access_token);
      localStorage.setItem('token', access_token);
      localStorage.setItem('user', JSON.stringify(user));

      // Connect WebSocket
      socketService.connect(access_token);

      return { success: true, user };
    } catch (error) {
      console.error('Registration error:', error);
      return {
        success: false,
        error: error.response?.data?.error || 'Registration failed',
      };
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    socketService.disconnect();
  };

  const value = {
    user,
    token,
    loading,
    login,
    register,
    logout,
    isAuthenticated: !!user,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

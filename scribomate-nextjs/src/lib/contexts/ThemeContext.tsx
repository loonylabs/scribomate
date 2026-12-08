'use client';

/**
 * ThemeContext - Dark mode context for Next.js
 * Migrated from React Native Expo
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { logger } from '@/lib/logging';

// Browser localStorage wrapper (replacing AsyncStorage from React Native)
const AsyncStorage = {
  getItem: (key: string) => Promise.resolve(typeof window !== 'undefined' ? localStorage.getItem(key) : null),
  setItem: (key: string, value: string) => Promise.resolve(typeof window !== 'undefined' ? localStorage.setItem(key, value) : undefined),
};

type Mode = 'light' | 'dark';

// Theme colors definition (matches original)
const themeColors = {
  light: {
    primary: '#6366F1',
    secondary: '#C084FC',
    tertiary: '#6EE7B7',
    danger: '#EF4444',
    warning: '#F59E0B',
    success: '#10B981',
    background: {
      main: '#F9FAFB',
      card: '#FFFFFF',
      elevated: '#E5E7EB',
      input: '#FFFFFF'
    },
    text: {
      primary: '#1F2937',
      secondary: '#4B5563',
      muted: '#9CA3AF',
      error: '#B91C1C',
      link: '#6366F1',
      white: '#FFFFFF',
    },
    border: '#D1D5DB',
    divider: '#E5E7EB'
  },
  dark: {
    primary: '#6366F1',
    secondary: '#C084FC',
    tertiary: '#6EE7B7',
    danger: '#EF4444',
    warning: '#F59E0B',
    success: '#10B981',
    background: {
      main: '#111827',
      card: '#1F2937',
      elevated: '#374151',
      input: '#1F2937'
    },
    text: {
      primary: '#F9FAFB',
      secondary: '#E5E7EB',
      muted: '#9CA3AF',
      error: '#FCA5A5',
      link: '#818CF8',
      white: '#FFFFFF'
    },
    border: '#4B5563',
    divider: '#374151'
  }
};

// Base theme structure
const baseTheme = {
  spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  borderRadius: { sm: 4, md: 8, lg: 12, full: 9999 },
  typography: {
    h1: { fontSize: 28, fontWeight: 'bold' as const },
    h2: { fontSize: 24, fontWeight: 'bold' as const },
    h3: { fontSize: 20, fontWeight: 'bold' as const },
    h4: { fontSize: 18, fontWeight: '600' as const },
    body: { fontSize: 16, fontWeight: 'normal' as const },
    small: { fontSize: 12, fontWeight: 'normal' as const },
    caption: { fontSize: 14, fontWeight: 'normal' as const },
  }
};

export interface ThemeContextType {
  mode: Mode;
  toggle: () => void;
  toggleTheme: () => void; // Alias for toggle
  isDarkMode: boolean;
  theme: typeof baseTheme & { colors: typeof themeColors.light };
}

const ThemeContext = createContext<ThemeContextType>(null!);

const THEME_STORAGE_KEY = 'themeMode';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<Mode>('light');
  const [isLoaded, setIsLoaded] = useState(false);

  // Load saved theme on initial render
  useEffect(() => {
    const loadTheme = async () => {
      try {
        const savedMode = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (savedMode === 'dark' || savedMode === 'light') {
          setMode(savedMode);
        }
      } catch (error) {
        logger.error('Error loading theme', { context: 'ThemeContext', error: String(error) });
      } finally {
        setIsLoaded(true);
      }
    };
    loadTheme();
  }, []);

  // Toggle and save to localStorage - wrapped in useCallback
  const toggle = useCallback(async () => {
    const newMode = mode === 'light' ? 'dark' : 'light';
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, newMode);
      setMode(newMode);
    } catch (error) {
      logger.error('Error saving theme', { context: 'ThemeContext', error: String(error) });
    }
  }, [mode]);

  // Sync with Tailwind dark class (only after initial load)
  useEffect(() => {
    if (isLoaded && typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', mode === 'dark');
    }
  }, [mode, isLoaded]);

  // Memoize theme object to prevent unnecessary re-renders
  const theme = useMemo(() => ({
    ...baseTheme,
    colors: mode === 'light' ? themeColors.light : themeColors.dark,
  }), [mode]);

  const isDarkMode = mode === 'dark';

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<ThemeContextType>(() => ({
    mode,
    toggle,
    toggleTheme: toggle,
    isDarkMode,
    theme,
  }), [mode, toggle, isDarkMode, theme]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

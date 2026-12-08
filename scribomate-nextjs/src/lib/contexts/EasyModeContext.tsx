// src/lib/contexts/EasyModeContext.tsx
'use client';

/**
 * EasyModeContext - Simple toggle for "Easy Mode" (children's book) settings
 * When enabled, simplifies UI and adjusts generation parameters for children's content
 */

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo } from 'react';
import { logger } from '@/lib/logging';

interface EasyModeContextType {
  isEasyMode: boolean;
  toggleEasyMode: () => void;
  setEasyMode: (value: boolean) => void;
}

const EasyModeContext = createContext<EasyModeContextType | undefined>(undefined);

const STORAGE_KEY = 'scribomate.easyMode';

export function EasyModeProvider({ children }: { children: ReactNode }) {
  const [isEasyMode, setIsEasyModeState] = useState(() => {
    // Load from localStorage on init
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        return saved === 'true';
      } catch {
        return false;
      }
    }
    return false;
  });

  // Persist to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, String(isEasyMode));
      } catch (error) {
        logger.warn('Failed to save to localStorage', { context: 'EasyModeContext', error: String(error) });
      }
    }
  }, [isEasyMode]);

  const toggleEasyMode = useCallback(() => {
    setIsEasyModeState((prev) => !prev);
  }, []);

  const setEasyMode = useCallback((value: boolean) => {
    setIsEasyModeState(value);
  }, []);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<EasyModeContextType>(() => ({
    isEasyMode,
    toggleEasyMode,
    setEasyMode,
  }), [isEasyMode, toggleEasyMode, setEasyMode]);

  return (
    <EasyModeContext.Provider value={value}>
      {children}
    </EasyModeContext.Provider>
  );
}

export function useEasyMode(): EasyModeContextType {
  const context = useContext(EasyModeContext);
  if (context === undefined) {
    throw new Error('useEasyMode must be used within an EasyModeProvider');
  }
  return context;
}

export default EasyModeContext;

// src/lib/contexts/AutoSaveContext.tsx
'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react';
import { AsyncStorage } from '@/lib/storage/storage-adapter';
import { logger } from '@/lib/logging';

// Type for auto save settings
export type AutoSaveType = {
  bookCreatorBrowser: boolean;
  sectionCreatorBrowser: boolean;
  bookCreatorCloud: boolean;
  sectionCreatorCloud: boolean;
};

// Type for the context
type AutoSaveContextType = {
  autoSave: AutoSaveType;
  updateAutoSave: (newSettings: AutoSaveType) => void;
  hasAutoSave: (type: keyof AutoSaveType) => boolean;
};

// Create the context
const AutoSaveContext = createContext<AutoSaveContextType | undefined>(undefined);

// Provider props type
type ProviderProps = {
  children: ReactNode;
};

export const AutoSaveProvider: React.FC<ProviderProps> = ({ children }) => {
  // State for auto save settings (all default to false)
  const [autoSave, setAutoSave] = useState<AutoSaveType>({
    bookCreatorBrowser: false,
    sectionCreatorBrowser: false,
    bookCreatorCloud: false,
    sectionCreatorCloud: false
  });

  // Load saved settings on initial render
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const savedSettings = await AsyncStorage.getItem('autoSaveSettings');
        if (savedSettings) {
          setAutoSave(JSON.parse(savedSettings));
        }
      } catch (error) {
        logger.error('Error loading auto save settings', { context: 'AutoSaveContext', error: String(error) });
      }
    };

    loadSettings();
  }, []);

  // Update settings and save to storage - wrapped in useCallback
  const updateAutoSave = useCallback(async (newSettings: AutoSaveType) => {
    try {
      await AsyncStorage.setItem('autoSaveSettings', JSON.stringify(newSettings));
      setAutoSave(newSettings);
    } catch (error) {
      logger.error('Error saving auto save settings', { context: 'AutoSaveContext', error: String(error) });
    }
  }, []);

  // Helper to check if a specific auto save type is enabled - wrapped in useCallback
  const hasAutoSave = useCallback((type: keyof AutoSaveType) => autoSave[type] === true, [autoSave]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<AutoSaveContextType>(() => ({
    autoSave,
    updateAutoSave,
    hasAutoSave,
  }), [autoSave, updateAutoSave, hasAutoSave]);

  return (
    <AutoSaveContext.Provider value={value}>
      {children}
    </AutoSaveContext.Provider>
  );
};

// Hook for easy access to the context
export const useAutoSave = (): AutoSaveContextType => {
  const context = useContext(AutoSaveContext);
  if (!context) {
    throw new Error("useAutoSave must be used within an AutoSaveProvider");
  }
  return context;
};

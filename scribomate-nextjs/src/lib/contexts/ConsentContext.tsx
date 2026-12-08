// src/lib/contexts/ConsentContext.tsx
// Simplified consent context - only essential cookies (no marketing, no banner needed)
// According to § 25 Abs. 2 TDDDG, technically necessary cookies are exempt from consent requirements
'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from "react";
import { AsyncStorage } from '@/lib/storage/storage-adapter';
import { logger } from '@/lib/logging';

// Type for consent state - only essential cookies (marketing removed)
export type ConsentType = {
  essential: boolean;
};

// Type for the context - simplified, no banner functions needed
type CookieConsentContextType = {
  consent: ConsentType;
  hasConsent: (type: keyof ConsentType) => boolean;
};

// Create the context
const ConsentContext = createContext<CookieConsentContextType | undefined>(undefined);

// Provider props type
type ProviderProps = {
  children: ReactNode;
};

export const ConsentProvider: React.FC<ProviderProps> = ({ children }) => {
  // Essential is always true - technically necessary for the service
  const [consent, setConsent] = useState<ConsentType>({ essential: true });

  // Load saved consent on initial render (for backward compatibility)
  useEffect(() => {
    const loadConsent = async () => {
      try {
        const savedConsent = await AsyncStorage.getItem('userConsent');
        if (savedConsent) {
          const parsed = JSON.parse(savedConsent);
          // Only keep essential, ignore any legacy marketing consent
          setConsent({ essential: parsed.essential ?? true });
        }
        // Save the simplified consent (removes any legacy marketing consent)
        await AsyncStorage.setItem('userConsent', JSON.stringify({ essential: true }));
      } catch (error) {
        logger.error('Error loading consent settings', { context: 'ConsentContext', error: String(error) });
      }
    };

    loadConsent();
  }, []);

  // Helper to check if a specific consent type is granted
  // Essential is always true - wrapped in useCallback
  const hasConsent = useCallback((type: keyof ConsentType) => consent[type] === true, [consent]);

  // Memoized context value to prevent unnecessary re-renders
  const value = useMemo<CookieConsentContextType>(() => ({
    consent,
    hasConsent,
  }), [consent, hasConsent]);

  return (
    <ConsentContext.Provider value={value}>
      {/* No banner needed - only essential cookies that are legally exempt */}
      {children}
    </ConsentContext.Provider>
  );
};

// Hook for easy access to the context
export const useConsent = (): CookieConsentContextType => {
  const context = useContext(ConsentContext);
  if (!context) {
    throw new Error("useConsent must be used within a ConsentProvider");
  }
  return context;
};

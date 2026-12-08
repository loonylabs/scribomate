'use client';

/**
 * ForceUpdateContext — global React state for "server demands a force update".
 * Triggered by the apiFetch wrapper via forceUpdateBus as soon as a response
 * carries the header X-Min-Client-Version > APP_VERSION.
 *
 * Once `required = true`, ForceUpdateModal renders a full-screen block over
 * the entire app. The only way out: reload via the button.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { forceUpdateBus } from '@/lib/api/forceUpdateBus';

interface ForceUpdateState {
  required: boolean;
}

const ForceUpdateContext = createContext<ForceUpdateState>({ required: false });

export function ForceUpdateProvider({ children }: { children: ReactNode }) {
  const [required, setRequired] = useState(false);

  useEffect(() => {
    return forceUpdateBus.subscribe(() => setRequired(true));
  }, []);

  return (
    <ForceUpdateContext.Provider value={{ required }}>
      {children}
    </ForceUpdateContext.Provider>
  );
}

export function useForceUpdate(): ForceUpdateState {
  return useContext(ForceUpdateContext);
}

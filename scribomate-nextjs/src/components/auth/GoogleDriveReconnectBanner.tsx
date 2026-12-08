'use client';

import React from 'react';
import { useAuth } from '@/lib/contexts/AuthContext';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

/**
 * GoogleDriveReconnectBanner
 * 
 * Displayed when the backend signals that Google Drive tokens are expired/revoked
 * and a fresh OAuth consent flow is required.
 */
export function GoogleDriveReconnectBanner() {
  const { isGoogleAuthRequired, setGoogleAuthRequired, signInWithGoogle } = useAuth();

  console.log('[GoogleDriveReconnectBanner] Render check. isGoogleAuthRequired:', isGoogleAuthRequired);

  if (!isGoogleAuthRequired) return null;

  const handleReconnect = async () => {
    try {
      await signInWithGoogle();
      // The redirect will happen, and useOAuthTokenSync will handle the rest
    } catch (error) {
      console.error('Failed to initiate Google reconnect:', error);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ height: 0, opacity: 0 }}
        animate={{ height: 'auto', opacity: 1 }}
        exit={{ height: 0, opacity: 0 }}
        className="bg-amber-600 text-white overflow-hidden"
      >
        <div className="max-w-7xl mx-auto py-2 px-4 sm:px-6 lg:px-8 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center flex-1 min-w-0">
            <span className="flex p-2 rounded-lg bg-amber-800">
              <AlertTriangle className="h-5 w-5 text-white" aria-hidden="true" />
            </span>
            <p className="ml-3 font-medium truncate">
              <span className="md:hidden">GDrive connection lost!</span>
              <span className="hidden md:inline">Your Google Drive connection has expired. Re-connect to see your images and videos.</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReconnect}
              className="flex items-center justify-center px-4 py-1.5 border border-transparent rounded-md shadow-sm text-sm font-medium text-amber-600 bg-white hover:bg-amber-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-amber-500 transition-colors"
            >
              <RefreshCw className="h-4 w-4 mr-2" />
              Reconnect Google
            </button>
            <button
              onClick={() => setGoogleAuthRequired(false)}
              className="p-1 rounded-md hover:bg-amber-700 focus:outline-none transition-colors"
              aria-label="Dismiss"
            >
              <X className="h-5 w-5 text-white" />
            </button>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

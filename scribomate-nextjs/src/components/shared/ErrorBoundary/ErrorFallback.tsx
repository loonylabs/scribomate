'use client';

import React from 'react';

interface ErrorFallbackProps {
  error: Error;
  resetError: () => void;
}

export const ErrorFallback: React.FC<ErrorFallbackProps> = ({ error, resetError }) => {
  return (
    <div className="flex items-center justify-center min-h-screen bg-highlight p-4">
      <div className="w-full max-w-2xl mx-auto bg-panel shadow-xl rounded-2xl p-8 text-center">

        <div className="text-6xl mb-4" role="img" aria-label="Warning">
          ⚠️
        </div>

        <h1 className="text-3xl font-bold text-text-primary mb-2">
          Ein Fehler ist aufgetreten
        </h1>

        <p className="text-lg text-text-secondary mb-6">
          Das hätte nicht passieren sollen. Wir haben den Fehler protokolliert und arbeiten an einer Lösung.
        </p>

        {/* Error details section for debugging */}
        <div className="text-left bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-500/30 rounded-lg p-4 mb-8 max-h-48 overflow-y-auto">
          <p className="text-sm font-semibold text-red-800 dark:text-red-200 mb-1">Fehlerdetails:</p>
          <pre className="text-xs text-red-700 dark:text-red-300 whitespace-pre-wrap break-all">
            {error.toString()}
          </pre>
        </div>

        <button
          onClick={resetError}
          className="px-8 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-opacity-75 transition-transform transform hover:scale-105"
        >
          Erneut versuchen
        </button>

      </div>
    </div>
  );
};

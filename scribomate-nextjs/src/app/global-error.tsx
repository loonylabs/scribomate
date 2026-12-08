'use client';

/**
 * Global Error Page - Root Layout Error Boundary
 *
 * This is a special error boundary that catches errors in the root layout.
 * It MUST include its own <html> and <body> tags because the root layout
 * may have failed to render.
 *
 * Note: This page cannot use i18n hooks because the I18nProvider may not be available.
 * Uses inline styles as fallback since Tailwind may not be loaded.
 */

import { useEffect } from 'react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    // Log to console since logger may not be available
    console.error('Global error caught:', error);
  }, [error]);

  return (
    <html lang="de">
      <body
        style={{
          margin: 0,
          padding: 0,
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
          backgroundColor: '#f0ebe0',
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            maxWidth: '500px',
            margin: '0 auto',
            padding: '32px',
            backgroundColor: '#f5f2eb',
            borderRadius: '16px',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
            textAlign: 'center',
            border: '1px solid #c9c2b5',
          }}
        >
          {/* Error Icon */}
          <div
            style={{
              width: '64px',
              height: '64px',
              margin: '0 auto 24px',
              borderRadius: '50%',
              backgroundColor: '#fef2f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '32px',
            }}
          >
            ⚠️
          </div>

          {/* Title */}
          <h1
            style={{
              margin: '0 0 8px',
              fontSize: '24px',
              fontWeight: 'bold',
              color: '#262626',
            }}
          >
            Kritischer Fehler
          </h1>
          <p style={{ margin: '0 0 8px', fontSize: '14px', color: '#6b7280' }}>
            Critical Error
          </p>

          {/* Description */}
          <p
            style={{
              margin: '0 0 24px',
              fontSize: '16px',
              color: '#4a4542',
              lineHeight: 1.5,
            }}
          >
            Ein schwerwiegender Fehler ist aufgetreten. Die Anwendung konnte nicht geladen
            werden.
          </p>
          <p style={{ margin: '0 0 24px', fontSize: '14px', color: '#6b7280' }}>
            A critical error occurred. The application could not be loaded.
          </p>

          {/* Error Details */}
          <details style={{ marginBottom: '24px', textAlign: 'left' }}>
            <summary
              style={{
                cursor: 'pointer',
                fontSize: '14px',
                color: '#92828d',
                marginBottom: '8px',
              }}
            >
              Technische Details / Technical Details
            </summary>
            <div
              style={{
                padding: '12px',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '8px',
                fontSize: '12px',
                fontFamily: 'monospace',
                color: '#b91c1c',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
              }}
            >
              {error.message}
              {error.digest && `\n\nDigest: ${error.digest}`}
            </div>
          </details>

          {/* Action Button */}
          <button
            onClick={reset}
            style={{
              padding: '12px 24px',
              backgroundColor: '#8b5cf6',
              color: 'white',
              fontSize: '16px',
              fontWeight: 600,
              border: 'none',
              borderRadius: '8px',
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
            onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#7c3aed')}
            onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#8b5cf6')}
          >
            Seite neu laden / Reload Page
          </button>
        </div>
      </body>
    </html>
  );
}

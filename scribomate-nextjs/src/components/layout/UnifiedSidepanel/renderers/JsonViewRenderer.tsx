'use client';

// src/components/layout/UnifiedSidepanel/renderers/JsonViewRenderer.tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';
import { logger } from '@/lib/logging';

interface JsonViewRendererProps {
  data: any;
}

/**
 * JsonViewRenderer - Displays data as formatted JSON
 * Useful for debugging and data inspection
 */
export const JsonViewRenderer: React.FC<JsonViewRendererProps> = ({ data }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = React.useState(false);

  const jsonString = React.useMemo(() => {
    try {
      return JSON.stringify(data, null, 2);
    } catch {
      return 'Unable to serialize data';
    }
  }, [data]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonString);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      logger.error('Failed to copy', { context: 'JsonViewRenderer', error: String(err) });
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header with copy button */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border">
        <span className="text-sm font-medium text-text-secondary">
          {t('json.title', 'JSON Data')}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 px-2 py-1 text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-green-500" />
              {t('common.copied', 'Copied!')}
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              {t('common.copy', 'Copy')}
            </>
          )}
        </button>
      </div>

      {/* JSON Content */}
      <div className="flex-1 overflow-auto p-4">
        <pre className="text-xs font-mono text-text-secondary whitespace-pre-wrap break-all">
          {jsonString}
        </pre>
      </div>
    </div>
  );
};

export default JsonViewRenderer;

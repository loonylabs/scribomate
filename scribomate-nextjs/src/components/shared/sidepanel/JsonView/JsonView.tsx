// src/components/shared/sidepanel/JsonView/JsonView.tsx
'use client';

/**
 * JsonView component for displaying and editing JSON data
 * Uses @uiw/react-json-view for tree visualization
 */
import React, { useState, useEffect } from 'react';
import { Copy, Pencil, Save, Loader2 } from 'lucide-react';
import { RichTooltip } from '@/components/shared/RichTooltip';
import JsonViewLib from '@uiw/react-json-view';
import { useScribomateBookStorage } from '@/lib/contexts/ScribomateBookStorageContext';
import { logger } from '@/lib/logging';

interface JsonViewProps {
  /** Optional title override */
  title?: string;
  /** Optional data override (defaults to scribomateBookData from context) */
  data?: any;
  /** Callback when data is updated via edit mode */
  onUpdate?: (data: any) => void;
}

export function JsonView({
  title = 'Unified Storage (scribomate_book_data)',
  data: externalData,
  onUpdate: externalOnUpdate,
}: JsonViewProps) {
  // Direct access to unified storage
  const { data: contextData, updateData, isLoading } = useScribomateBookStorage();

  // Use external data if provided, otherwise use context data
  const scribomateBookData = externalData ?? contextData;
  const handleUpdate = externalOnUpdate ?? ((updatedData: any) => updateData(() => updatedData));

  const [isEditing, setIsEditing] = useState(false);
  const [jsonText, setJsonText] = useState(() => JSON.stringify(scribomateBookData, null, 2));
  const [copySuccess, setCopySuccess] = useState(false);

  // Update jsonText when scribomateBookData changes and we're not editing
  useEffect(() => {
    if (!isEditing) {
      setJsonText(JSON.stringify(scribomateBookData, null, 2));
    }
  }, [scribomateBookData, isEditing]);

  // Format the JSON nicely
  const formattedJson = JSON.stringify(scribomateBookData, null, 2);

  // Handle copy to clipboard
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch (error) {
      logger.error('Failed to copy JSON to clipboard', { context: 'JsonView', error: String(error) });
    }
  };

  // Toggle edit mode
  const toggleEditMode = () => {
    if (isEditing) {
      // Leaving edit mode, try to save changes
      try {
        // Parse the JSON to validate it
        const updatedData = JSON.parse(jsonText);

        if (!updatedData || typeof updatedData !== 'object') {
          throw new Error('Invalid JSON structure');
        }

        // Log for debugging
        logger.debug('Saving updated ScribomateBookData', { context: 'JsonView' });

        // Update storage
        handleUpdate(updatedData);
      } catch (error) {
        // Invalid JSON format
        logger.error('Error parsing JSON', { context: 'JsonView', error: String(error) });
        alert('Invalid JSON format. Changes not applied.');
        // Reset to the original JSON
        setJsonText(formattedJson);
      }
    }

    // Toggle editing mode
    setIsEditing(!isEditing);
  };

  // Detect dark mode from document
  const isDarkMode = typeof window !== 'undefined'
    ? document.documentElement.classList.contains('dark')
    : false;

  return (
    <div className="p-4 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-lg font-semibold text-text-primary">
          {title}
        </h3>

        <div className="flex gap-2">
          {/* Copy Button */}
          <RichTooltip content="Copy to clipboard" size="compact">
            <button
              type="button"
              onClick={handleCopy}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                copySuccess
                  ? 'bg-green-500 text-white'
                  : 'bg-highlight hover:bg-highlight-hover text-text-muted'
              }`}
            >
              <Copy className="w-4 h-4" />
            </button>
          </RichTooltip>

          {/* Edit/Save Button */}
          <RichTooltip content={isEditing ? 'Save changes' : 'Edit JSON'} size="compact">
            <button
              type="button"
              onClick={toggleEditMode}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                isEditing
                  ? 'bg-purple-600 hover:bg-purple-700 text-white'
                  : 'bg-highlight hover:bg-highlight-hover text-text-muted'
              }`}
            >
              {isEditing ? <Save className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
            </button>
          </RichTooltip>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="flex flex-col items-center justify-center p-8">
          <Loader2 className="w-12 h-12 text-purple-600 animate-spin" />
          <p className="mt-4 text-text-secondary">Loading storage data...</p>
        </div>
      )}

      {/* JSON Content */}
      {!isLoading && (
        <div className="flex-1 overflow-hidden bg-highlight rounded-lg border border-border">
          {isEditing ? (
            <textarea
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="w-full h-full p-3 bg-transparent text-text-primary font-mono text-xs resize-none focus:outline-none"
              spellCheck={false}
            />
          ) : (
            <div className="w-full h-full overflow-auto p-3">
              <JsonViewLib
                value={scribomateBookData}
                collapsed={2}
                displayDataTypes={false}
                displayObjectSize={true}
                enableClipboard={true}
                style={{
                  '--w-rjv-font-family': 'monospace',
                  '--w-rjv-color': 'var(--tw-prose-body)',
                  '--w-rjv-key-string': '#a855f7',
                  '--w-rjv-background-color': 'transparent',
                  '--w-rjv-line-color': isDarkMode ? '#4b5563' : '#d1d5db',
                  '--w-rjv-arrow-color': '#6b7280',
                  '--w-rjv-info-color': '#9ca3af',
                  '--w-rjv-type-string-color': '#10b981',
                  '--w-rjv-type-int-color': '#f59e0b',
                  '--w-rjv-type-float-color': '#f59e0b',
                  '--w-rjv-type-bigint-color': '#f59e0b',
                  '--w-rjv-type-boolean-color': '#8b5cf6',
                  '--w-rjv-type-date-color': '#ec4899',
                  '--w-rjv-type-url-color': '#3b82f6',
                  '--w-rjv-type-null-color': '#ef4444',
                  '--w-rjv-type-nan-color': '#ef4444',
                  '--w-rjv-type-undefined-color': '#6b7280',
                } as React.CSSProperties}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default JsonView;

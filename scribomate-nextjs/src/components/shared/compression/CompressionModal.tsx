// src/components/shared/compression/CompressionModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { CompressionLevel } from '@/lib/config/entities/types';

interface CompressionModalProps {
  visible: boolean;
  entityTitle: string;
  defaultLevel: CompressionLevel;
  isCompressing: boolean;
  onClose: () => void;
  onCompress: (level: CompressionLevel) => void;
}

/**
 * Modal for selecting compression level
 */
export function CompressionModal({
  visible,
  entityTitle,
  defaultLevel,
  isCompressing,
  onClose,
  onCompress
}: CompressionModalProps) {
  const [selectedLevel, setSelectedLevel] = useState<CompressionLevel>(defaultLevel);
  const [mounted, setMounted] = useState(false);

  // Ensure we only render portal on client
  useEffect(() => {
    setMounted(true);
  }, []);

  const compressionLevels: Array<{
    level: CompressionLevel;
    label: string;
    description: string;
    reduction: string;
    emoji: string;
  }> = [
    {
      level: 'low',
      label: 'Low',
      description: 'Main info + important details',
      reduction: '~40%',
      emoji: '📄'
    },
    {
      level: 'mid',
      label: 'Mid',
      description: 'Only main information',
      reduction: '~60%',
      emoji: '📋'
    },
    {
      level: 'high',
      label: 'High',
      description: 'Minimal (name + core only)',
      reduction: '~80%',
      emoji: '📦'
    }
  ];

  const handleCompress = () => {
    onCompress(selectedLevel);
  };

  if (!visible || !mounted) return null;

  const modalContent = (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm transition-opacity"
        style={{ zIndex: 99998 }}
        onClick={!isCompressing ? onClose : undefined}
      />

      {/* Modal */}
      <div
        className="fixed inset-0 flex items-center justify-center p-4 pointer-events-none"
        style={{ zIndex: 99999 }}
      >
        <div
          className="
            bg-panel
            rounded-2xl shadow-2xl
            w-full max-w-md
            border border-border
            overflow-hidden
            pointer-events-auto
          "
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border">
            <div className="flex items-center gap-3">
              <span className="text-2xl">🗜️</span>
              <h2 className="text-lg font-bold text-text-primary">
                Compress {entityTitle}
              </h2>
            </div>
            <button
              onClick={onClose}
              disabled={isCompressing}
              className="
                p-2 rounded-lg
                hover:bg-highlight-hover
                transition-colors
                disabled:opacity-50 disabled:cursor-not-allowed
              "
            >
              <span className="text-xl">✕</span>
            </button>
          </div>

          {/* Description */}
          <div className="px-6 py-4 bg-surface/50">
            <p className="text-sm text-text-secondary">
              Select compression level to reduce context size for AI calls:
            </p>
          </div>

          {/* Level Selection */}
          <div className="px-6 py-4 space-y-3">
            {compressionLevels.map((item) => (
              <button
                key={item.level}
                onClick={() => setSelectedLevel(item.level)}
                disabled={isCompressing}
                className={`
                  w-full p-4 rounded-xl border-2 text-left transition-all
                  ${selectedLevel === item.level
                    ? 'border-purple-500 bg-purple-500/10 dark:bg-purple-500/20'
                    : 'border-border bg-panel/50 hover:border-border'
                  }
                  ${isCompressing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
                `}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{item.emoji}</span>
                    <span className={`
                      text-base font-semibold
                      ${selectedLevel === item.level
                        ? 'text-purple-600 dark:text-purple-400'
                        : 'text-text-primary'
                      }
                    `}>
                      {item.label}
                    </span>
                  </div>
                  <span className="text-sm font-bold text-green-600 dark:text-green-400">
                    {item.reduction}
                  </span>
                </div>
                <p className="text-sm text-text-secondary">
                  {item.description}
                </p>
              </button>
            ))}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 px-6 py-4 bg-surface/50 border-t border-border">
            <button
              onClick={onClose}
              disabled={isCompressing}
              className="
                px-5 py-2.5 rounded-lg font-medium
                bg-highlight hover:bg-highlight-hover
                text-text-primary
                transition-colors
                disabled:opacity-50 disabled:cursor-not-allowed
              "
            >
              Cancel
            </button>

            <button
              onClick={handleCompress}
              disabled={isCompressing}
              className="
                px-5 py-2.5 rounded-lg font-semibold
                bg-purple-500 hover:bg-purple-600
                text-white
                transition-all
                disabled:bg-highlight-hover disabled:cursor-not-allowed
                flex items-center gap-2
                shadow-md hover:shadow-lg
              "
            >
              {isCompressing && (
                <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              )}
              <span>
                {isCompressing ? 'Compressing...' : 'Compress'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </>
  );

  // Render modal using portal to escape container
  return createPortal(modalContent, document.body);
}

export default CompressionModal;

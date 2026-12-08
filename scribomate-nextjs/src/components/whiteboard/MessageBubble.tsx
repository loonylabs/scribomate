'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Bot, UserIcon, Pencil, Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { MarkdownRenderer } from '@/components/shared';
import type { ConversationMessage } from '@/shared/types/whiteboard.types';

export interface MessageBubbleProps {
  message: ConversationMessage;
  onEdit?: (newContent: string) => void;
}

export function MessageBubble({ message, onEdit }: MessageBubbleProps) {
  const { t, i18n } = useTranslation();
  const isUser = message.role === 'user';
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(message.content);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea and focus when edit mode opens
  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(editValue.length, editValue.length);
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [isEditing]);

  const handleEditStart = () => {
    setEditValue(message.content);
    setIsEditing(true);
  };

  const handleEditSave = () => {
    if (editValue.trim() && editValue.trim() !== message.content) {
      onEdit?.(editValue.trim());
    }
    setIsEditing(false);
  };

  const handleEditCancel = () => {
    setEditValue(message.content);
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleEditSave();
    } else if (e.key === 'Escape') {
      handleEditCancel();
    }
  };

  return (
    <div className={cn('relative group', isUser ? 'flex flex-row-reverse gap-3' : 'flex flex-row gap-3')}>
      {/* Avatar - inline on desktop, overlay on mobile */}
      <div
        className={cn(
          'shrink-0 w-8 h-8 rounded-full flex items-center justify-center transition-colors z-10',
          // Mobile: overlay pinned to bubble corner — sits INSIDE the row
          // (no negative offsets) so it never overflows the viewport.
          'max-md:absolute max-md:w-9 max-md:h-9 max-md:-top-4',
          isUser
            ? 'bg-violet-500 text-white shadow-lg shadow-violet-500/20 max-md:right-0'
            : 'bg-highlight border border-border/40 text-text-muted max-md:left-0',
        )}
      >
        {isUser ? <UserIcon size={16} className="md:w-4 md:h-4 w-3 h-3" /> : <Bot size={16} className="md:w-4 md:h-4 w-3 h-3" />}
      </div>

      {/* Message */}
      {/* min-w-0 is required on the flex child — without it, markdown content
          with long unbreakable tokens (URLs, code) refuses to shrink below
          its intrinsic min-content width and forces horizontal overflow. */}
      <div className={cn('flex-1 min-w-0 max-w-[85%] md:max-w-[85%] max-md:max-w-full', isUser ? 'items-end' : 'items-start')}>
        {/* Role label + edit icon — on mobile positioned next to avatar */}
        <div className={cn(
          'flex items-center gap-2 mb-1.5',
          // Desktop: normal flow
          'md:justify-start',
          // Mobile: absolute, aligned with avatar top edge
          'max-md:absolute max-md:-top-3.5 max-md:z-10',
          isUser
            ? 'md:justify-end max-md:right-10'
            : 'md:justify-start max-md:left-10',
        )}>
          {onEdit && isUser && !isEditing && (
            <button
              onClick={handleEditStart}
              className="md:opacity-0 md:group-hover:opacity-100 transition-opacity p-0.5 rounded text-text-muted hover:text-text-primary"
              title={t('whiteboard.editMessage', 'Nachricht bearbeiten')}
            >
              <Pencil size={12} />
            </button>
          )}
          <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted">
            {isUser ? t('whiteboard.you', 'Du') : t('whiteboard.ai', 'Scribo AI')}
          </span>
          {onEdit && !isUser && !isEditing && (
            <button
              onClick={handleEditStart}
              className="md:opacity-0 md:group-hover:opacity-100 transition-opacity p-0.5 rounded text-text-muted hover:text-text-primary"
              title={t('whiteboard.editMessage', 'Nachricht bearbeiten')}
            >
              <Pencil size={12} />
            </button>
          )}
        </div>

        {/* Bubble */}
        {isEditing ? (
          <div
            className={cn(
              'rounded-2xl transition-all duration-300 break-words [overflow-wrap:anywhere]',
              isUser
                ? 'bg-violet-600/90 dark:bg-violet-700/80 rounded-br-md shadow-lg shadow-violet-500/5'
                : 'bg-surface backdrop-blur-sm rounded-bl-md border border-border shadow-sm'
            )}
          >
            <textarea
              ref={textareaRef}
              value={editValue}
              onChange={(e) => {
                setEditValue(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${e.target.scrollHeight}px`;
              }}
              onKeyDown={handleKeyDown}
              className={cn(
                'w-full bg-transparent p-4 resize-none outline-none text-sm leading-relaxed',
                isUser ? 'text-white placeholder-white/50' : 'text-text-primary'
              )}
              rows={1}
            />
            <div className={cn('flex gap-1.5 px-3 pb-3', isUser ? 'justify-end' : 'justify-start')}>
              <button
                onClick={handleEditCancel}
                className={cn(
                  'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
                  isUser
                    ? 'text-white/70 hover:bg-white/10'
                    : 'text-text-muted hover:bg-highlight-hover'
                )}
              >
                <X size={11} />
                {t('common.cancel', 'Abbrechen')}
              </button>
              <button
                onClick={handleEditSave}
                className={cn(
                  'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
                  isUser
                    ? 'bg-white/20 text-white hover:bg-white/30'
                    : 'bg-primary/10 text-primary hover:bg-primary/20'
                )}
              >
                <Check size={11} />
                {t('common.save', 'Speichern')}
              </button>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'p-4 rounded-2xl transition-all duration-300 break-words [overflow-wrap:anywhere]',
              isUser
                ? 'bg-violet-600/90 dark:bg-violet-700/80 text-white rounded-br-md shadow-lg shadow-violet-500/5'
                : 'bg-surface backdrop-blur-sm text-text-primary rounded-bl-md border border-border shadow-sm'
            )}
          >
            <MarkdownRenderer
              content={message.content}
              variant={isUser ? 'light' : 'chat'}
            />
          </div>
        )}

        {/* Timestamp */}
        {!isEditing && (
          <p
            className={cn(
              'text-[10px] font-medium mt-1.5 transition-colors',
              isUser ? 'text-right' : 'text-left',
              'text-text-muted'
            )}
          >
            {new Date(message.timestamp).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </div>
  );
}

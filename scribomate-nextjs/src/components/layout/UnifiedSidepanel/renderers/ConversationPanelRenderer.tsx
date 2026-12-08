'use client';

// src/components/layout/UnifiedSidepanel/renderers/ConversationPanelRenderer.tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquare } from 'lucide-react';
import { ConversationPanelConfig, SidepanelBehaviors } from '../types';

interface ConversationPanelRendererProps {
  config: ConversationPanelConfig;
  data: any;
  onUpdate?: (key: string, value: any) => void;
  behaviors?: SidepanelBehaviors;
  metadata?: Record<string, any>;
}

/**
 * ConversationPanelRenderer - Placeholder for conversation UI
 * Full implementation to be built with WhiteboardScreen integration
 */
export const ConversationPanelRenderer: React.FC<ConversationPanelRendererProps> = ({
  config,
  data,
  onUpdate,
  behaviors,
  metadata,
}) => {
  const { t } = useTranslation();

  const messages = data?.messages || [];
  const placeholder = config?.promptPlaceholder || t('conversation.placeholder', 'Type your message...');

  return (
    <div className="flex flex-col h-full">
      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center py-8">
            <MessageSquare className="w-12 h-12 text-text-muted mb-3" />
            <p className="text-text-muted text-sm">
              {t('conversation.empty', 'No messages yet. Start a conversation!')}
            </p>
          </div>
        ) : (
          messages.map((msg: any, idx: number) => (
            <div
              key={idx}
              className={`p-3 rounded-lg max-w-[85%] ${
                msg.role === 'user'
                  ? 'ml-auto bg-purple-500 text-white'
                  : 'mr-auto bg-highlight text-text-primary'
              }`}
            >
              <p className="text-sm">{msg.content}</p>
            </div>
          ))
        )}
      </div>

      {/* Input Area - Placeholder */}
      <div className="p-4 border-t border-border">
        <div className="flex gap-2">
          <input
            type="text"
            placeholder={placeholder}
            className="flex-1 px-4 py-2 rounded-lg bg-highlight border-0 text-sm text-text-primary placeholder:text-text-muted"
            disabled
          />
          <button
            type="button"
            disabled
            className="px-4 py-2 bg-purple-500 text-white rounded-lg opacity-50 cursor-not-allowed"
          >
            {t('common.send', 'Send')}
          </button>
        </div>
        <p className="text-xs text-text-muted mt-2 text-center">
          {t('conversation.comingSoon', 'Full conversation UI coming soon')}
        </p>
      </div>
    </div>
  );
};

export default ConversationPanelRenderer;

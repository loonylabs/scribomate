/**
 * AI Assistant Type Definitions
 */

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  metadata?: MessageMetadata;
}

export interface MessageMetadata {
  model?: string;
  tokens?: number;
  processingTime?: number;
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: Message[];
  createdAt: Date;
  updatedAt: Date;
  metadata?: ConversationMetadata;
}

export interface ConversationMetadata {
  bookId?: string;
  sectionId?: string;
  context?: string;
  model?: string;
}

export interface AIRequest {
  prompt: string;
  context?: string;
  model?: string;
  maxTokens?: number;
  temperature?: number;
  systemPrompt?: string;
}

export interface AIResponse {
  content: string;
  model: string;
  tokens: {
    prompt: number;
    completion: number;
    total: number;
  };
  processingTime: number;
  finishReason: 'stop' | 'length' | 'content_filter' | 'error';
}

export interface AIError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface SuggestionRequest {
  text: string;
  type: 'improve' | 'expand' | 'summarize' | 'rephrase' | 'continue';
  context?: string;
  style?: 'formal' | 'casual' | 'creative' | 'technical';
}

export interface SuggestionResponse {
  original: string;
  suggestion: string;
  explanation?: string;
  alternatives?: string[];
}

export interface WritingStyle {
  id: string;
  name: string;
  description: string;
  examples?: string[];
}

export const WRITING_STYLES: WritingStyle[] = [
  {
    id: 'formal',
    name: 'Formal',
    description: 'Professional and academic writing style'
  },
  {
    id: 'casual',
    name: 'Casual',
    description: 'Friendly and conversational tone'
  },
  {
    id: 'creative',
    name: 'Creative',
    description: 'Expressive and imaginative language'
  },
  {
    id: 'technical',
    name: 'Technical',
    description: 'Clear and precise technical documentation'
  },
  {
    id: 'narrative',
    name: 'Narrative',
    description: 'Storytelling and descriptive prose'
  }
];

export default {
  WRITING_STYLES
};

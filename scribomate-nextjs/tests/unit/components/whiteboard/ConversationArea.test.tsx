// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConversationArea } from '@/components/whiteboard/ConversationArea';
import React from 'react';

// Mock translations
vi.mock('react-i18next', () => ({
  // Required by modules that pull in the i18n config; without it the whole
  // suite fails to load rather than failing a test.
  initReactI18next: { type: '3rdParty', init: () => {} },
  useTranslation: () => ({
    t: (key: string, def: string) => def,
    i18n: { language: 'en' },
  }),
}));

// Mock ModelSelectorButton
vi.mock('@/components/shared/ModelSelectorButton', () => ({
  ModelSelectorButton: () => <div data-testid="model-selector">ModelSelector</div>,
}));

// Mock useUserRole — ConversationArea renders the real ModelSelectorSendButton,
// which now reads useUserRole() (→ useAuth()). Mock it to avoid the AuthProvider
// dependency; admin → the full selector path renders (value irrelevant here).
vi.mock('@/lib/hooks/useUserRole', () => ({
  useUserRole: () => ({ role: 'admin', isAdmin: true, isModerator: false, isPrivileged: true, isLoading: false }),
}));

// Mock SmartOptionsBar
vi.mock('./SmartOptionsBar', () => ({
  SmartOptionsBar: () => <div data-testid="smart-options">SmartOptions</div>,
}));

// Mock JudyContext
vi.mock('@/lib/contexts/JudyContext', () => ({
  useJudyOptional: () => null,
}));

// Mock judyEventBus
vi.mock('@/lib/judy/judyEventBus', () => ({
  judyEventBus: { emitTourAction: vi.fn() },
}));

// Mock ModelSelectionContext
vi.mock('@/lib/contexts/ModelSelectionContext', () => ({
  useModelSelection: () => ({
    selectedModel: 'gpt-4',
    updateModel: vi.fn(),
    getSelectedModel: vi.fn().mockReturnValue('gpt-4'),
    getModelInfo: vi.fn().mockReturnValue({ modelFamily: 'GPT-4' }),
    setSelectedModel: vi.fn(),
    getTemperature: vi.fn().mockReturnValue(0.7),
    setTemperature: vi.fn(),
    getDefaultModelForUseCase: vi.fn().mockReturnValue('gpt-4'),
    getTemperatureConfig: vi.fn().mockReturnValue({ default: 0.7, min: 0, max: 1 }),
    getTemperaturePreset: vi.fn().mockReturnValue('balanced'),
    setTemperaturePreset: vi.fn(),
    getReasoningEffort: vi.fn().mockReturnValue('medium'),
    setReasoningEffort: vi.fn(),
    supportsReasoning: vi.fn().mockReturnValue(false),
    availableModels: [],
    isLoadingModels: false,
  }),
}));

// Mock useCaretOverlap hook (used for button transparency)
vi.mock('@/lib/hooks/useCaretOverlap', () => ({
  useCaretOverlap: () => ({
    zones: { button: { isCaretInZone: false } },
  }),
}));

describe('ConversationArea', () => {
  it('should NOT render the old "Your Turn" header after refactor', () => {
    render(
      <ConversationArea
        conversationHistory={[]}
        isLoading={false}
        onSendMessage={() => {}}
        smartOptions={['Option 1']}
        showTopicSwitch={false}
        onSmartOptionClick={() => {}}
      />
    );

    expect(screen.queryByText('Your Turn')).toBeNull();
  });

  it('should render the command-input container', () => {
    const { container } = render(
      <ConversationArea
        conversationHistory={[]}
        isLoading={false}
        onSendMessage={() => {}}
        smartOptions={[]}
        showTopicSwitch={false}
        onSmartOptionClick={() => {}}
      />
    );

    const commandInput = container.querySelector('.command-input');
    expect(commandInput).not.toBeNull();
  });

});

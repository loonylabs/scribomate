/**
 * Contexts Index - Barrel export for all contexts
 * Phase 2 Week 4: Core Contexts Migration (6 contexts)
 * Phase 2 Week 5: Remaining Contexts Migration (6 contexts)
 * Total: 12 contexts
 */

// ===== Week 4: Core Contexts =====

// Theme Context
export { ThemeProvider, useTheme } from './ThemeContext';

// Auth Context
export { AuthProvider, useAuth } from './AuthContext';

// Model Selection Context
export {
  ModelSelectionProvider,
  useModelSelection,
  type ModelTier,
  type ModelInfo,
  type UseCase,
  type UseCaseModelConfig,
  type ModelSelections
} from './ModelSelectionContext';

// Toast Context
export {
  ToastProvider,
  useToastContext,
  useToast,
  showGlobalToast,
  registerGlobalToast,
  unregisterGlobalToast,
  type Toast,
  type ToastType,
  type ToastAction,
  type QuotaInfo,
  type ToastContextType
} from './ToastContext';

// Book Storage Context
export {
  ScribomateBookStorageProvider,
  useScribomateBookStorage,
  getEmptyScribomateBookData,
  type ScribomateBookData
} from './ScribomateBookStorageContext';

// Quota Context
export {
  QuotaProvider,
  useQuotaContext,
  useQuota
} from './QuotaContext';

// ===== Week 5: Remaining Contexts =====

// Confirm Dialog Context
export {
  ConfirmDialogProvider,
  useConfirmDialog,
  type ConfirmDialogConfig
} from './ConfirmDialogContext';

// Consent Context
export {
  ConsentProvider,
  useConsent,
  type ConsentType
} from './ConsentContext';

// Easy Mode Context
export {
  EasyModeProvider,
  useEasyMode
} from './EasyModeContext';

// Auto Save Context
export {
  AutoSaveProvider,
  useAutoSave,
  type AutoSaveType
} from './AutoSaveContext';

// User Profile Context
export {
  UserProfileProvider,
  useUserProfile,
  type UserProfile
} from './UserProfileContext';

// Whiteboard Session Context
export {
  WhiteboardSessionProvider,
  useWhiteboardSession
} from './WhiteboardSessionContext';

// Judy Context
export {
  JudyProvider,
  useJudy,
  useJudyOptional
} from './JudyContext';

// TTS Selection Context
export {
  TTSSelectionProvider,
  useTTSSelection,
  type TTSSelection,
  type TTSVoice
} from './TTSSelectionContext';

// Series Context
export {
  SeriesProvider,
  useSeries,
  type Series,
  type SeriesEpisode,
  type SeriesData
} from './SeriesContext';

// Delete Preview Context
export {
  DeletePreviewProvider,
  useDeletePreview,
  type DeleteEntityType,
  type DeletePreviewConfig,
  type DeletePreviewCallback
} from './DeletePreviewContext';

// Regeneration Preview Context (Whiteboard "Story neu erstellen")
export {
  RegenerationPreviewProvider,
  useRegenerationPreview,
  type RegenerationPreviewResult
} from './RegenerationPreviewContext';

// Force Update Context (PWA Version-Gate)
export {
  ForceUpdateProvider,
  useForceUpdate
} from './ForceUpdateContext';

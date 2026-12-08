/**
 * Agent Service — Public API
 *
 * Whiteboard-Auto-Pilot only after R42-Closure-Sweep (R101-Delete).
 * The full E2E orchestration (BookCreator-AP / Export-Studio-AP /
 * Timeline-AP) was deleted; the only surviving agent pipeline is the
 * Whiteboard one, which runs under
 * `WhiteboardAgentPipelineOrchestrator` (in `lib/services/jobs/orchestrators/`).
 */

// Config
export { buildAgentConfig, AGENT_DEFAULTS } from './agent.config';

// Types
export {
  AGENT_PHASES,
  type AgentPhase,
  type AgentPipelineType,
  type AgentConfig,
  type AgentPipelineState,
  type AgentPhaseResult,
  type PhaseHandler,
} from './agent.types';

// Shared helpers
export { executeWithRetry } from './shared/executeWithRetry';

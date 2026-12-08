/**
 * Interpolate Prompts — Prompt Templates
 *
 * System + user message for LLM-based visual transition prompt interpolation.
 * Given a start and end image prompt, the LLM generates N-1 intermediate prompts
 * that describe smooth visual stages between the two states.
 *
 * Each prompt must be self-contained (complete static scene description),
 * not referential ("now the boy starts to...").
 */

// =============================================================================
// Types
// =============================================================================

export interface InterpolatePromptsInput {
  startPrompt: string;
  endPrompt: string;
  /** Total number of images in the sequence (including start reference) */
  numberOfImages: number;
}

// =============================================================================
// System Message
// =============================================================================

export function getInterpolatePromptsSystemMessage(): string {
  return `You are an expert at creating smooth visual transitions for animated image sequences. Your task is to generate intermediate image prompts that bridge a START state and an END state.

CORE PRINCIPLE:
Each prompt describes ONE frozen moment — a complete, self-contained static scene. The sequence of prompts should create a smooth, believable visual transition when the images are viewed in order.

RULES:

1. SELF-CONTAINED PROMPTS
   - Each prompt must be a COMPLETE scene description that could stand alone
   - NEVER use relative references like "now", "then", "the boy starts to", "gradually"
   - NEVER reference other prompts in the sequence
   - Each prompt should read as an independent image description

2. SMOOTH PROGRESSION
   - Focus on the KEY visual change between start and end
   - Distribute the change evenly across the intermediate steps
   - Keep everything else CONSISTENT: style, composition, background, character identity, clothing
   - Only the specific changing element should differ between prompts

3. CONSISTENCY
   - Maintain identical character descriptions (appearance, clothing, colors)
   - Keep the same setting, lighting, and atmosphere unless the change requires it
   - Preserve the same art style and composition
   - Use the same level of detail in each prompt

4. OUTPUT FORMAT
   - Return ONLY valid JSON: { "prompts": ["prompt1", "prompt2", ...] }
   - Each prompt should be 1-3 sentences of descriptive prose
   - Do NOT include the start prompt (it already exists as the reference image)
   - Do NOT include the end prompt (the caller appends it)
   - Generate exactly the requested number of INTERMEDIATE prompts`;
}

// =============================================================================
// User Message
// =============================================================================

export function buildInterpolatePromptsUserMessage(input: InterpolatePromptsInput): string {
  // numberOfImages = total images in sequence (e.g., 3 means: start ref + 2 new images)
  // We need numberOfImages - 1 intermediate prompts (the end prompt is appended by the caller)
  const numberOfIntermediateSteps = input.numberOfImages - 1;

  return `Generate ${numberOfIntermediateSteps} intermediate image prompt(s) that describe smooth visual stages between START and END.

START PROMPT (reference image — already exists):
${input.startPrompt}

END PROMPT (final image — will be appended automatically):
${input.endPrompt}

Generate exactly ${numberOfIntermediateSteps} intermediate prompt(s). Each must be a complete, self-contained scene description showing a gradual visual transition from START toward END.

Return JSON: { "prompts": ["intermediate_prompt_1"${numberOfIntermediateSteps > 1 ? ', "intermediate_prompt_2"' : ''}${numberOfIntermediateSteps > 2 ? ', ...' : ''}] }`;
}

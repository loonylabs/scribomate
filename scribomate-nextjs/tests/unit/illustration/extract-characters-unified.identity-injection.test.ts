/**
 * Regression-guard for the gender-flip bug.
 *
 * Before the fix, ExtractCharactersUnifiedUseCase only injected
 * `name | description | traits` into the EXISTING-CHARACTERS prompt block.
 * Identity (gender, species, role, isProtagonist) was missing, so when the
 * LLM extracted the visual descriptions it would happily "guess" a gender
 * for an existing character — and sometimes flip it (Zibbo `männlich` (male) →
 * `female`). The persistence layer's write-if-empty policy did not save us
 * because the LLM's flipped value reached the API response.
 *
 * The fix injects the canonical identity block from `cnt_entities` into
 * the LLM prompt and tells the system prompt to copy it 1:1 onto the
 * matching extracted character. This file asserts that the prompt contains
 * BOTH halves of the contract:
 *   1. The user-prompt EXISTING CHARACTERS block carries gender/species/
 *      role/isProtagonist for every existing entry.
 *   2. The system prompt contains the IDENTITY RULE that forbids overriding
 *      those fields based on prose.
 */

import { describe, it, expect } from 'vitest';
import { ExtractCharactersUnifiedUseCase } from '@/usecases/ai-usecases/illustration/ExtractCharactersUnifiedUseCase';
import { buildSystemMessage } from '@/lib/ai/prompts/illustration/extract-characters-unified.prompts';
import type { ExtractCharactersUnifiedInput } from '@/shared/types/tti.usecase.types';

/**
 * The format-builder is `protected` on the UseCase class. We expose it via
 * a thin subclass so the test can call it without spinning up the full
 * LLM-execution path.
 */
class TestableUseCase extends ExtractCharactersUnifiedUseCase {
  public buildPrompt(input: ExtractCharactersUnifiedInput): string {
    // formatUserMessage is protected — TS-cast the access-tunnel.
    return (this as unknown as {
      formatUserMessage: (i: ExtractCharactersUnifiedInput) => string;
    }).formatUserMessage(input);
  }
}

const useCase = new TestableUseCase();

const baseInput = (
  overrides: Partial<ExtractCharactersUnifiedInput> = {},
): ExtractCharactersUnifiedInput => ({
  storyTitle: 'Zibbo und das Flüstern der Stille',
  premise: 'Eine wilde Maus trifft auf einen weisen Fuchs.',
  sections: [
    { title: 'Section 1', content: 'Zibbo flitzte durch den Wald…' },
  ],
  ...overrides,
});

describe('ExtractCharactersUnifiedUseCase — identity injection (gender-flip regression)', () => {
  it('user prompt carries gender + species + role + isProtagonist for each existing character', () => {
    const prompt = useCase.buildPrompt(
      baseInput({
        existingCharacters: [
          {
            id: 'e-zibbo',
            name: 'Zibbo',
            description: 'Eine rastlose Maus.',
            traits: ['hyperaktiv', 'impulsiv'],
            gender: 'male',
            species: 'Maus',
            role: 'Protagonist',
            isProtagonist: true,
          },
          {
            id: 'e-elian',
            name: 'Elian',
            description: 'Ein weiser Fuchs.',
            traits: ['ruhig', 'besonnen'],
            gender: 'male',
            species: 'Fuchs',
            role: 'Mentor und Freund',
            isProtagonist: false,
          },
        ],
      }),
    );

    // Header must mention the identity-authority contract.
    expect(prompt).toMatch(/EXISTING CHARACTERS/);
    expect(prompt).toMatch(/never override gender\/species\/role\/isProtagonist/);

    // Per-character identity payload must be present.
    expect(prompt).toMatch(/Zibbo \| gender: male \| species: Maus \| role: Protagonist \| isProtagonist: true/);
    expect(prompt).toMatch(/Elian \| gender: male \| species: Fuchs \| role: Mentor und Freund \| isProtagonist: false/);
  });

  it('omits identity suffix when the existing-block does not carry those fields (legacy)', () => {
    // Edge case: a freshly-restored book without identity in cnt_entities.
    // The LLM falls back to the "GENDER + SPECIES for NEW characters"
    // defensive block — but the format-string for the existing-block
    // simply omits the identity pipes when the source has no data.
    const prompt = useCase.buildPrompt(
      baseInput({
        existingCharacters: [
          { id: 'e-x', name: 'Mystery', description: 'Anonymer Charakter.' },
        ],
      }),
    );
    expect(prompt).toMatch(/- Mystery \| description: Anonymer Charakter\. \| traits: none/);
    // No stray pipes for missing identity fields.
    expect(prompt).not.toMatch(/Mystery \| gender:/);
    expect(prompt).not.toMatch(/Mystery \| species:/);
  });

  it('skips the EXISTING CHARACTERS block entirely when there are no existing entries', () => {
    const prompt = useCase.buildPrompt(baseInput({ existingCharacters: [] }));
    expect(prompt).not.toMatch(/EXISTING CHARACTERS/);
  });
});

describe('extract-characters-unified system prompt — IDENTITY RULE wording', () => {
  it('contains the explicit "NEVER override" instruction for both modes', () => {
    const protagonistPlus = buildSystemMessage('protagonist-plus');
    const allCharacters = buildSystemMessage('all-characters');

    for (const sys of [protagonistPlus, allCharacters]) {
      // The hard rule must appear verbatim — this is the regression guard.
      expect(sys).toMatch(/IDENTITY RULE/);
      expect(sys).toMatch(/NEVER override or "correct" them based on the\s+story prose/);
      // The defensive fallback for NEW characters must remain intact.
      expect(sys).toMatch(/GENDER \+ SPECIES for NEW characters/);
    }
  });
});

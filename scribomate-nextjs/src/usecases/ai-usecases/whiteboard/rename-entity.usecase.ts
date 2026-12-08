/**
 * Rename Entity UseCase (Whiteboard Story)
 *
 * Replaces a given entity name (main character, supporting character, setting, book title)
 * across a bundle of prose fields in ONE LLM call. Handles grammatical inflections,
 * possessives and pronoun references so that e.g. "Spindeldürrs Hut" becomes
 * "Schusters Hut" when renaming "Spindeldürr" → "Schuster".
 *
 * Non-prose name fields are replaced deterministically by the calling API route —
 * this UseCase only handles prose.
 *
 * Input: { oldName, newName, entityType, proseFields: Record<string, string> }
 * Output: { proseFields: Record<string, string> } — same keys, with name-references rewritten.
 *
 * @module usecases/ai-usecases/whiteboard/rename-entity.usecase
 */

import { ScribomateBaseAIUseCase, BaseAIRequest, BaseAIResult } from '../base';
import type { UseCase } from '@/shared/config/model-availability.config';
import { logger } from '@/lib/logging';
import type { Locale } from '@/lib/ai/schemas/types';

// ============================================
// TYPES
// ============================================

export type RenameEntityType =
  | 'bookTitle'
  | 'mainCharacter'
  | 'supportingCharacter'
  | 'setting';

export interface RenameEntityInput {
  oldName: string;
  newName: string;
  entityType: RenameEntityType;
  /** Map of stable keys → prose text. Same keys are returned with replaced content. */
  proseFields: Record<string, string>;
}

export interface RenameEntityRequest extends BaseAIRequest<RenameEntityInput> {
  prompt: RenameEntityInput;
  bookLanguage: Locale;
  model: string;
}

export interface RenameEntityResult extends BaseAIResult {
  proseFields: Record<string, string>;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

// ============================================
// PROMPTS (inline — simple, no domain-specific templating needed)
// ============================================

function getSystemMessage(locale: Locale): string {
  if (locale === 'de') {
    return [
      'Du bist ein Lektor, der einen Eigennamen in einem bereits geschriebenen Text konsistent ersetzt.',
      'Ersetze ausschließlich Vorkommen des angegebenen Namens sowie dessen Flexionen (Genitiv, Dativ, Possessiv) und eindeutige Rückverweise.',
      'Pronomen (er, sie, sein, ihr) bleiben unverändert, solange sie grammatikalisch zum neuen Namen passen.',
      'Verändere NIEMALS den Stil, die Handlung, die Wortwahl oder andere Namen. Keine Umformulierungen, keine Ergänzungen, keine Auslassungen.',
      'Antworte AUSSCHLIESSLICH mit validem JSON gemäß dem vorgegebenen Schema — keine Prosa, keine Markdown-Codeblöcke.',
    ].join(' ');
  }
  return [
    'You are an editor replacing a proper name consistently throughout existing prose.',
    'Only replace occurrences of the given name, plus its possessives ("\'s"), declensions, and unambiguous back-references.',
    'Pronouns (he, she, they, their) remain unchanged as long as they still fit the new name grammatically.',
    'NEVER change style, plot, wording, or other names. No rephrasing, no additions, no omissions.',
    'Respond ONLY with valid JSON matching the provided schema — no prose, no markdown fences.',
  ].join(' ');
}

function buildUserMessage(input: RenameEntityInput, locale: Locale): string {
  const { oldName, newName, entityType, proseFields } = input;
  const jsonInput = JSON.stringify(proseFields, null, 2);

  const entityLabel =
    locale === 'de'
      ? { bookTitle: 'Buchtitel', mainCharacter: 'Hauptfigur', supportingCharacter: 'Nebenfigur', setting: 'Schauplatz' }[entityType]
      : { bookTitle: 'book title', mainCharacter: 'main character', supportingCharacter: 'supporting character', setting: 'setting' }[entityType];

  if (locale === 'de') {
    return [
      `ENTITÄT-TYP: ${entityLabel}`,
      `ALTER NAME: "${oldName}"`,
      `NEUER NAME: "${newName}"`,
      '',
      'EINGABEFELDER (JSON-Objekt — Keys sind Pfad-Identifier, Werte sind Prosa-Texte):',
      '```json',
      jsonInput,
      '```',
      '',
      'AUFGABE: Gib ein JSON-Objekt mit **exakt denselben Keys** zurück. Jeder Wert ist der überarbeitete Text mit dem ersetzten Namen inkl. korrekter Flexionen. Keine Keys hinzufügen, keine weglassen.',
      '',
      'Antwortformat:',
      '{ "proseFields": { "<key>": "<rewrittenText>", ... } }',
    ].join('\n');
  }

  return [
    `ENTITY TYPE: ${entityLabel}`,
    `OLD NAME: "${oldName}"`,
    `NEW NAME: "${newName}"`,
    '',
    'INPUT FIELDS (JSON object — keys are path identifiers, values are prose texts):',
    '```json',
    jsonInput,
    '```',
    '',
    'TASK: Return a JSON object with **exactly the same keys**. Each value is the rewritten text with the name replaced incl. correct inflections. Do not add or remove keys.',
    '',
    'Response format:',
    '{ "proseFields": { "<key>": "<rewrittenText>", ... } }',
  ].join('\n');
}

// ============================================
// USECASE CLASS
// ============================================

export class RenameEntityUseCase extends ScribomateBaseAIUseCase<
  RenameEntityInput,
  RenameEntityRequest,
  RenameEntityResult
> {
  readonly useCase: UseCase = 'whiteboard-rename-entity';

  private _currentLocale: Locale = 'de';
  private _currentInput?: RenameEntityInput;

  protected get systemMessage(): string {
    return getSystemMessage('de');
  }

  protected override getSystemMessage(_request?: RenameEntityRequest): string {
    return getSystemMessage(this._currentLocale);
  }

  protected getUserTemplate(): (formattedPrompt: string) => string {
    return (_formatted: string) => {
      if (!this._currentInput) return _formatted;
      return buildUserMessage(this._currentInput, this._currentLocale);
    };
  }

  public override async execute(request: RenameEntityRequest): Promise<RenameEntityResult> {
    this._currentLocale = request.bookLanguage || 'de';
    this._currentInput = request.prompt;

    const fieldCount = Object.keys(request.prompt?.proseFields || {}).length;
    const totalChars = Object.values(request.prompt?.proseFields || {}).reduce(
      (sum, v) => sum + (v?.length || 0),
      0,
    );

    if (fieldCount === 0) {
      throw new Error('proseFields must contain at least one entry');
    }
    if (!request.prompt?.oldName || !request.prompt?.newName) {
      throw new Error('oldName and newName are required');
    }
    if (request.prompt.oldName === request.prompt.newName) {
      throw new Error('oldName and newName must differ');
    }

    logger.debug('[RenameEntityUseCase] Starting rename', {
      context: 'RenameEntityUseCase',
      metadata: {
        locale: this._currentLocale,
        entityType: request.prompt.entityType,
        oldName: request.prompt.oldName,
        newName: request.prompt.newName,
        fieldCount,
        totalChars,
        model: request.model,
      },
    });

    return super.execute(request);
  }

  protected createResult(
    content: string,
    usedPrompt: string,
    thinking?: string,
  ): RenameEntityResult {
    // Strip markdown fences if present
    let clean = content.trim();
    if (clean.startsWith('```json')) clean = clean.slice(7);
    if (clean.startsWith('```')) clean = clean.slice(3);
    if (clean.endsWith('```')) clean = clean.slice(0, -3);
    clean = clean.trim();

    let parsed: { proseFields?: Record<string, string> };
    try {
      parsed = JSON.parse(clean);
    } catch (error) {
      logger.error('[RenameEntityUseCase] Failed to parse JSON', {
        context: 'RenameEntityUseCase',
        error: error instanceof Error ? error.message : 'Unknown error',
        metadata: { preview: content.substring(0, 500) },
      });
      throw new Error(
        `Failed to parse rename response: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }

    const returned = parsed?.proseFields;
    if (!returned || typeof returned !== 'object') {
      throw new Error('Rename response missing proseFields object');
    }

    // Verify schema integrity: every input key must be returned with a non-empty string.
    const inputKeys = Object.keys(this._currentInput?.proseFields || {});
    const missing: string[] = [];
    const invalid: string[] = [];
    for (const key of inputKeys) {
      const val = returned[key];
      if (val === undefined || val === null) {
        missing.push(key);
      } else if (typeof val !== 'string' || val.trim().length === 0) {
        invalid.push(key);
      }
    }
    if (missing.length > 0 || invalid.length > 0) {
      logger.error('[RenameEntityUseCase] Schema mismatch', {
        context: 'RenameEntityUseCase',
        metadata: { missing, invalid, inputKeyCount: inputKeys.length },
      });
      throw new Error(
        `Rename response schema mismatch: missing=[${missing.join(',')}], invalid=[${invalid.join(',')}]`,
      );
    }

    // Only keep known keys (drop any extras the model invented)
    const proseFields: Record<string, string> = {};
    for (const key of inputKeys) {
      proseFields[key] = returned[key];
    }

    logger.debug('[RenameEntityUseCase] Rename parsed successfully', {
      context: 'RenameEntityUseCase',
      metadata: { fieldCount: inputKeys.length },
    });

    return {
      proseFields,
      model: this.modelConfig?.name || 'unknown',
      usedPrompt,
      generatedContent: content,
      thinking,
      inputTokens: 0,
      outputTokens: 0,
    } as RenameEntityResult;
  }
}

export const renameEntityUseCase = new RenameEntityUseCase();

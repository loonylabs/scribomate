import { extractContextData } from './data-extractor';
import type { ExtractedContextData, SectionContext, BookContext } from './data-extractor';
import {
  formatPrompt,
  formatUserInstruction,
  formatCurrentSection,
  formatCurrentBeat,
  formatCurrentBeatProminent,
  formatNarrativeProminent,
  formatStyleProminent,
  formatPreviousSections,
  formatNextSections,
  formatBookContext,
  FormatBookContextOptions,
  formatWritingInstructions,
  formatWritingGuidanceForBeat,
  WritingInstructionsInput,
} from './prompt-formatter';
import { SectionBeat } from '@/shared/types/wizard.types';

// Re-exporting the interfaces to maintain the public API of the module
export { ExtractedContextData, SectionContext, BookContext };

/**
 * BookContextRequestParser (Facade)
 *
 * This class now acts as a facade, orchestrating the parsing and formatting process.
 * - Data Extraction: Delegated to the `extractContextData` function in `data-extractor.ts`.
 * - Prompt Formatting: Delegated to the `formatPrompt` function in `prompt-formatter.ts`.
 *
 * This separation of concerns makes the code more modular, maintainable, and testable.
 */
export class BookContextRequestParser {
  /**
   * Parses a request body by extracting structured data and then formatting it into a
   * comprehensive string prompt for the LLM.
   *
   * @param requestBody The raw request body from the controller.
   * @returns A fully formatted string prompt.
   */
  static parseRequest(requestBody: any): string {
    if (typeof requestBody === 'string') {
      return requestBody;
    }

    // 1. Delegate data extraction
    const extractedData = extractContextData(requestBody);

    // 2. Delegate prompt formatting
    const prompt = formatPrompt(extractedData);

    return prompt;
  }

  /**
   * A simple wrapper for use cases that might need a slightly different entry point.
   * Currently just adds a newline.
   */
  static parseRequestForUseCase(requestBody: any, useCaseName: string = ''): string {
    const result = this.parseRequest(requestBody);
    return `\n\n${result}`;
  }

  // ========================================================================
  // MODULAR FORMATTING METHODS (Facade implementations)
  // These methods delegate to the new, separated formatting functions
  // to maintain the existing public API for any external consumers.
  // ========================================================================

  /**
   * Extracts structured context data from the request body.
   * DELEGATE: Calls the `extractContextData` function from `data-extractor.ts`.
   */
  public static extractContextData(requestBody: any): ExtractedContextData {
    return extractContextData(requestBody);
  }

  /**
   * Formats the user instruction.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatUserInstruction(userInstruction?: string): string {
    return formatUserInstruction(userInstruction);
  }

  /**
   * Formats the current section being worked on.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatCurrentSection(sectionData: any): string {
    return formatCurrentSection(sectionData);
  }

  /**
   * Formats the current beat.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatCurrentBeat(beat?: SectionBeat): string {
    return formatCurrentBeat(beat);
  }

  /**
   * Formats the current beat with high prominence for draft generation.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatCurrentBeatProminent(beat?: SectionBeat): string {
    return formatCurrentBeatProminent(beat);
  }

  /**
   * Formats the narrative with high prominence for draft generation.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatNarrativeProminent(narrative?: any): string {
    return formatNarrativeProminent(narrative);
  }

  /**
   * Formats the writing style with high prominence for draft generation.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatStyleProminent(style?: any): string {
    return formatStyleProminent(style);
  }

  /**
   * Formats previous sections for context.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatPreviousSections(
    previousSections?: SectionContext[],
    options?: { includeFullDraft?: boolean }
  ): string {
    return formatPreviousSections(previousSections, options);
  }

  /**
   * Formats upcoming sections for transition planning.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatNextSections(nextSections?: SectionContext[], transition?: string): string {
    return formatNextSections(nextSections, transition);
  }

  /**
   * Formats the overarching book context (genre, setting, characters, etc.).
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatBookContext(bookContext: any, options?: FormatBookContextOptions): string {
    return formatBookContext(bookContext, options);
  }

  /**
   * Formats dynamic writing instructions derived from narrative/style/beat.
   * Uses fallback hierarchy: Beat > Narrative/Style > BookType defaults > Generic defaults.
   * Shows BOTH global and scene levels for transparent LLM instruction.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatWritingInstructions(input: WritingInstructionsInput): string {
    return formatWritingInstructions(input);
  }

  /**
   * Formats global writing guidance for BEAT generation.
   * Shows only GLOBAL level (since beat generates scene values).
   * Provides honest fallback explanations based on what's available.
   * DELEGATE: Calls the implementation in `prompt-formatter.ts`.
   */
  public static formatWritingGuidanceForBeat(input: Omit<WritingInstructionsInput, 'beat'>): string {
    return formatWritingGuidanceForBeat(input);
  }
}

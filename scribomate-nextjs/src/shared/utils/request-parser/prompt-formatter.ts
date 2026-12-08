import { FlatFormatter } from '@loonylabs/llm-middleware';
import {
  genrePreset,
  settingPreset,
  plotPreset,
  narrativPreset,
  stylePreset,
  audiencePreset,
  characterPreset,
  worldLorePreset,
  otherEpisodesPreset,
} from '@/shared/utils/FlatFormatter/presets';
import {
  ExtractedContextData,
  SectionContext,
  BookContext,
} from './data-extractor';
import { formatConfigs } from './format-configs';
import { SectionBeat } from '@/shared/types/wizard.types';
import { logger } from '@/lib/logging';
import {
  getStyleDefaults,
  type GlobalStyleDimensions,
  type SceneStyleDimensions,
} from '@/shared/config/style-dimensions.config';

/**
 * Main function to format the entire prompt string from extracted data.
 */
export function formatPrompt(data: ExtractedContextData): string {
  const {
    userInstruction,
    bookContext,
    sectionData,
    previousSections,
    nextSections,
    currentBeat,
    currentDraft,
    currentPolish,
    reflectionFeedback,
    sectionSummary,
  } = data;

  const sections: string[] = [];

  // 1. User Instruction
  if (userInstruction && userInstruction.trim()) {
    sections.push('# BENUTZERANWEISUNG');
    sections.push(`**${userInstruction.trim()}**`);
    sections.push('');
    sections.push('---');
  }

  // 2. Current Context
  sections.push('# AKTUELLER KONTEXT');

  logger.debug('[formatPrompt] sectionData check', {
    context: 'PromptFormatter',
    metadata: {
      hasSectionData: !!sectionData,
      sectionData: sectionData,
      allData: { sectionData, previousSections, nextSections, currentBeat }
    }
  });

  if (sectionData) {
    let sectionBlock = `## Aktueller Abschnitt (Nr. ${sectionData.sectionNr || 'Unbekannt'})\n**${sectionData.name || 'Unbekannt'}**`;

    // Content priority: polish -> draft -> description
    if (currentPolish?.content) {
      sectionBlock += `\n\n${currentPolish.content}`;
    } else if (currentDraft?.content) {
      sectionBlock += `\n\n${currentDraft.content}`;
    } else {
      sectionBlock += `\n\n${sectionData.description || 'Keine Beschreibung verfügbar'}`;
    }
    sections.push(sectionBlock);
  }

  // 3. Previous Sections
  if (previousSections && previousSections.length > 0) {
    sections.push('\n## VORHERIGE SECTIONS');
    previousSections.forEach((prev, idx) => {
      sections.push(`\n### Section ${prev.sectionNr}: ${prev.name}`);
      if (prev.fullDraft && idx === previousSections.length - 1) {
        sections.push('\n#### Vollständiger Draft der vorherigen Section');
        sections.push('*Für nahtlose Übergänge und Konsistenz*\n');
        sections.push(prev.fullDraft);
      }
      if (prev.summary) {
        sections.push(formatSummary(prev.summary));
      }
      if (prev.beat && idx === previousSections.length - 1) {
        sections.push(formatBeat(prev.beat, 'Beat der vorherigen Section'));
      }
    });
  }

  // 4. Next Sections
  if (nextSections && nextSections.length > 0) {
    sections.push('\n## KOMMENDE SECTIONS *(Für Übergangsplanung)*');
    nextSections.forEach(next => {
      sections.push(`\n### Section ${next.sectionNr}: ${next.name}`);
      if (next.description && next.description.trim()) {
        sections.push(next.description);
      }
    });
    sections.push('');
  }

  // 5. Current Beat
  if (currentBeat) {
    const formatted = FlatFormatter.flatten(currentBeat, formatConfigs.sectionBeat);
    if (formatted.trim()) {
      sections.push(`## Aktueller Beat\n${formatted}`);
    }
  }

  // 6. Reflection Feedback
  if (reflectionFeedback) {
    const formatted = FlatFormatter.flatten(reflectionFeedback, formatConfigs.reflectionFeedback);
    if (formatted.trim()) {
      sections.push(`## Qualitäts-Feedback\n${formatted}`);
    }
  }

  // 7. Book Context
  if (bookContext) {
    sections.push('\n# BUCHKONTEXT');
    if (bookContext.bookType) {
      sections.push(`**Buchtyp:** ${bookContext.bookType}`);
      sections.push('');
    }

    const coreMappings = [
      { key: 'genre', title: 'Genre', data: bookContext.genre, preset: genrePreset },
      { key: 'setting', title: 'Setting', data: bookContext.setting, preset: settingPreset },
      { key: 'narrative', title: 'Narrativ', data: bookContext.narrative, preset: narrativPreset },
      { key: 'style', title: 'Schreibstil', data: bookContext.style, preset: stylePreset },
      { key: 'characters', title: 'Charaktere', data: bookContext.characters, preset: characterPreset }
    ];

    coreMappings.forEach(({ title, data, preset }) => {
      if (data) {
        const formatted = formatEntity(data, preset, `## ${title}`);
        if (formatted.trim()) sections.push(formatted);
      }
    });

    // Story concept fallback for concept-based books (whiteboard-story, story-spark)
    if (bookContext.storyConcept) {
      const conceptFormatted = formatStoryConcept(bookContext.storyConcept);
      if (conceptFormatted.trim()) sections.push(conceptFormatted);
    }
  }

  // 8. Additional Info
  const additionalInfo: string[] = [];
  if (bookContext?.plot) {
    const formatted = formatEntity(bookContext.plot, plotPreset, '## Plot');
    if (formatted.trim()) additionalInfo.push(formatted);
  }
  if (bookContext?.audience) {
    const formatted = formatEntity(bookContext.audience, audiencePreset, '## Zielgruppe');
    if (formatted.trim()) additionalInfo.push(formatted);
  }
  if (sectionSummary) {
    const compact = formatSummary(sectionSummary, true);
    if (compact) additionalInfo.push(`## Abschnitts-Zusammenfassung\n${compact}`);
  }

  if (additionalInfo.length > 0) {
    sections.push('\n# ZUSÄTZLICHE INFORMATIONEN');
    sections.push(...additionalInfo);
  }

  return sections.join('\n\n');
}

// --- Helper Formatters ---

function formatSummary(summary: any, compact = false): string {
  const lines = [
    summary.timeframe && `- **Zeitrahmen:** ${summary.timeframe}`,
    summary.characters?.length && `- **Charaktere:** ${summary.characters.join(', ')}`,
    summary.locations?.length && `- **Schauplätze:** ${summary.locations.join(', ')}`,
    summary.plotProgression && `- **Handlungsfortschritt:** ${summary.plotProgression}`,
    summary.newInformation && `- **Neue Informationen:** ${summary.newInformation}`,
    summary.importantDetails && `- **Wichtige Details:** ${summary.importantDetails}`,
    summary.mood && `- **Stimmung:** ${summary.mood}`,
    summary.specificDetails?.length && `- **Spezifische Details:** ${Array.isArray(summary.specificDetails) ? summary.specificDetails.join('; ') : summary.specificDetails}`,
    summary.continuityNotes && `- **Kontinuität:** ${summary.continuityNotes}`,
    summary.openQuestions?.length && `- **Offene Fragen:** ${Array.isArray(summary.openQuestions) ? summary.openQuestions.join('; ') : summary.openQuestions}`,
    summary.endState && `- **Endzustand:** ${summary.endState}`,
  ].filter(Boolean);

  if (lines.length === 0) return '';
  if (compact) return lines.join('\n');
  return `\n#### Zusammenfassung\n${lines.join('\n')}`;
}

function formatBeat(beat: any, title: string): string {
  const lines = [
    `- **Ziel:** ${beat.goal || 'Nicht definiert'}`,
    `- **Konflikt:** ${beat.conflict || 'Nicht definiert'}`,
    `- **Wendung:** ${beat.turn || 'Nicht definiert'}`,
    beat.transition && `- **Geplanter Übergang:** "${beat.transition}"`,
    beat.location && `- **Schauplatz:** ${beat.location}`,
    beat.characters?.length && `- **Beteiligte Charaktere:** ${beat.characters.join(', ')}`,
  ].filter(Boolean);

  if (lines.length === 0) return '';
  return `\n#### ${title}\n${lines.join('\n')}`;
}

function formatEntity(data: any, preset: any, header: string): string {
  if (typeof data === 'string') {
    return `${header} (komprimiert)\n${data}`;
  }
  if (Array.isArray(data) && data.some(item => typeof item === 'string')) {
    const content = data.map((item, index) => {
      if (typeof item === 'string') {
        const firstLine = item.split('\n')[0];
        const nameMatch = firstLine.match(/^([^.]+?)(?:\s+ist|\s+war|\.|$)/);
        const name = nameMatch ? nameMatch[1].trim() : `Eintrag`;
        return `[${index + 1}] "${name}"\n${item}`;
      }
      return `[${index + 1}] ${preset.formatForLLM(item)}`;
    }).join('\n\n');
    return `${header}\n${content}`;
  }
  return preset.formatForLLM(data, header);
}


// ========================================================================
// MODULAR FORMATTING METHODS (for flexible use case-specific composition)
// ========================================================================

export function formatUserInstruction(userInstruction?: string): string {
  if (!userInstruction || !userInstruction.trim()) {
    return '';
  }
  return `# BENUTZERANWEISUNG\n\n**${userInstruction.trim()}**\n\n---\n\n`;
}

export function formatCurrentSection(sectionData: any): string {
  if (!sectionData) return '';
  const { sectionNr, name, description } = sectionData;
  return `## Aktueller Abschnitt (Nr. ${sectionNr || 'Unbekannt'})\n**${name || 'Unbekannt'}**\n\n${description || 'Keine Beschreibung verfügbar'}\n\n`;
}

export function formatCurrentBeat(beat?: SectionBeat): string {
  if (!beat) return '';
  const formatted = FlatFormatter.flatten(beat, formatConfigs.sectionBeat);
  if (!formatted.trim()) return '';
  return `## AKTUELLER BEAT\n*Die narrative Struktur für diesen Abschnitt*\n\n${formatted}\n\n`;
}

export function formatNarrativeProminent(narrative?: any): string {
  if (!narrative) return '';
  const sections: string[] = [];
  sections.push('# NARRATIV');
  sections.push('*Die erzählerische Stimme und Struktur, die du STRIKT befolgen musst*\n');

  // Use preset's formatForLLM for consistent formatting
  const formatted = narrativPreset.formatForLLM(narrative);
  if (!formatted.trim()) return '';

  sections.push(formatted);
  sections.push('\n**KRITISCH - PERSPEKTIVE:**');
  sections.push(`Die Perspektive ist "${narrative.perspective || 'Nicht definiert'}" und MUSS durchgehend eingehalten werden!`);
  sections.push('\n**WICHTIG:** Das NARRATIV definiert, WIE du schreibst. Halte dich an Erzähltechnik, Dialog-Stil, Satzkomplexität und Rhythmus!\n');
  sections.push('---\n');

  return sections.join('\n');
}

export function formatStyleProminent(style?: any): string {
  if (!style) return '';
  const sections: string[] = [];
  sections.push('# SCHREIBSTIL');
  sections.push('*Der Ton und Stil, den du STRIKT befolgen musst*\n');

  // Use preset's formatForLLM for consistent formatting
  const formatted = stylePreset.formatForLLM(style);
  if (!formatted.trim()) return '';

  sections.push(formatted);
  sections.push('\n**WICHTIG:** Der SCHREIBSTIL definiert Ton, Prosa-Stil und Vokabular. Halte dich an die angegebenen Stil-Einflüsse!\n');
  sections.push('---\n');

  return sections.join('\n');
}

export function formatCurrentBeatProminent(beat?: SectionBeat): string {
  if (!beat) return '';
  const sections: string[] = [];
  sections.push('# AKTUELLER BEAT');
  sections.push('*Die narrative Struktur, die du GENAU umsetzen musst*\n');

  sections.push(`**Ziel:** ${beat.goal || 'Nicht definiert'}`);
  sections.push(`**Konflikt:** ${beat.conflict || 'Nicht definiert'}`);
  sections.push(`**Wendung:** ${beat.turn || 'Nicht definiert'}`);

  if (beat.contentBullets && beat.contentBullets.length > 0) {
    sections.push('\n## HANDLUNGSABLAUF (EXAKT befolgen!)');
    sections.push('*Diese Punkte MÜSSEN in der finalen Section enthalten sein*\n');

    if (beat.contentBullets.length > 12) {
      logger.warn('ContentBullets list is very long', { context: 'PromptFormatter', metadata: { bulletCount: beat.contentBullets.length } });
    }
    beat.contentBullets.forEach((bullet, idx) => sections.push(`${idx + 1}. ${bullet}`));
    sections.push('');
  }

  if (beat.location) sections.push(`**Schauplatz:** ${beat.location}`);
  if (beat.characters?.length) sections.push(`**Beteiligte Charaktere:** ${beat.characters.join(', ')}`);
  if (beat.transition) sections.push(`**Geplanter Übergang:** "${beat.transition}"`);

  // Scene-specific style fields (if present in beat)
  const hasSceneStyleFields = beat.scenePacing || beat.sceneDetailLevel || beat.sceneEmotionalTone || beat.sceneApproach || beat.sceneFocus || beat.sceneProseStyle;
  if (hasSceneStyleFields) {
    sections.push('\n## SZENEN-STIL (vom Beat vorgegeben)');
    if (beat.scenePacing) sections.push(`**Tempo:** ${beat.scenePacing}`);
    if (beat.sceneDetailLevel) sections.push(`**Detailtiefe:** ${beat.sceneDetailLevel}`);
    if (beat.sceneEmotionalTone) sections.push(`**Emotionaler Ton:** ${beat.sceneEmotionalTone}`);
    if (beat.sceneApproach) sections.push(`**Schreibansatz:** ${beat.sceneApproach}`);
    if (beat.sceneFocus) sections.push(`**Szenen-Fokus:** ${beat.sceneFocus}`);
    if (beat.sceneProseStyle) sections.push(`**Prosa-Stil:** ${beat.sceneProseStyle}`);
    sections.push('');
  }

  sections.push('\n**WICHTIG:** Der Handlungsablauf ist VORGEGEBEN. Deine Aufgabe ist stilistisch gutes Schreiben, NICHT das Erfinden der Handlung!\n');
  sections.push('---\n');

  return sections.join('\n');
}

export function formatPreviousSections(previousSections?: SectionContext[], options?: { includeFullDraft?: boolean }): string {
  if (!previousSections?.length) return '';
  const sections: string[] = [];
  sections.push('## VORHERIGE SECTIONS\n');

  previousSections.forEach((prev, idx) => {
    sections.push(`\n### Section ${prev.sectionNr}: ${prev.name}`);
    if (options?.includeFullDraft && prev.fullDraft && idx === previousSections.length - 1) {
      sections.push('\n#### Vollständiger Draft der vorherigen Section');
      sections.push('*Für nahtlose Übergänge und Konsistenz*\n');
      sections.push(prev.fullDraft);
    }
    if (prev.summary) sections.push(formatSummary(prev.summary));
    if (prev.beat && idx === previousSections.length - 1) sections.push(formatBeat(prev.beat, 'Beat der vorherigen Section'));
  });
  return sections.join('\n') + '\n\n';
}

export function formatNextSections(nextSections?: SectionContext[], transition?: string): string {
  if (!nextSections?.length) return '';
  const sections: string[] = [];
  sections.push('## KOMMENDE SECTIONS *(Für Übergangsplanung)*\n');

  if (transition?.trim()) {
    const target = nextSections[0];
    sections.push(`**WICHTIG - ÜBERGANG ZUR NÄCHSTEN SECTION (Section ${target.sectionNr}: ${target.name}):**`);
    sections.push(`Der aktuelle Beat plant folgenden Übergang: "${transition}"`);
    sections.push('*Berücksichtige diesen geplanten Übergang am Ende deines Seitenentwurfs.*\n');
  }

  nextSections.forEach(next => {
    sections.push(`\n### Section ${next.sectionNr}: ${next.name}\n`);
    if (next.description?.trim()) sections.push(next.description + '\n');
  });
  return sections.join('\n') + '\n';
}

export interface FormatBookContextOptions {
  exclude?: ('genre' | 'worldLore' | 'seriesContext' | 'setting' | 'audience' | 'plot' | 'narrative' | 'style' | 'characters')[];
}

/**
 * Format a story concept (from Whiteboard Story or Story Spark) as structured context.
 * These concept-based books don't have separate entity fields —
 * all context is consolidated in a single concept object.
 */
function formatStoryConcept(concept: any): string {
  if (!concept) return '';
  const parts: string[] = [];

  if (concept.premise) {
    parts.push(`## Prämisse\n${concept.premise}`);
  }

  if (concept.mainCharacter) {
    const mc = concept.mainCharacter;
    let charBlock = `## Hauptcharakter\n**${mc.name || 'Unbekannt'}**`;
    if (mc.description) charBlock += `\n${mc.description}`;
    if (mc.traits?.length) charBlock += `\n- Eigenschaften: ${mc.traits.join(', ')}`;
    parts.push(charBlock);
  }

  if (concept.supportingCharacters?.length) {
    const lines = concept.supportingCharacters
      .map((c: any) => `- **${c.name}**: ${c.role || c.description || ''}`)
      .join('\n');
    parts.push(`## Nebencharaktere\n${lines}`);
  }

  if (concept.setting) {
    const s = concept.setting;
    let settingBlock = `## Setting\n**${s.name || 'Unbekannt'}**`;
    if (s.description) settingBlock += `\n${s.description}`;
    if (s.atmosphere) settingBlock += `\n- Atmosphäre: ${s.atmosphere}`;
    parts.push(settingBlock);
  }

  if (concept.tone) {
    parts.push(`## Ton\n${concept.tone}`);
  }

  // Sections/chapters outline (brief)
  const chapters = concept.sections || concept.chapters;
  if (chapters?.length) {
    const lines = chapters
      .map((ch: any) => `${ch.index != null ? ch.index + 1 : ''}. **${ch.title}**: ${ch.outline || ''}`)
      .join('\n');
    parts.push(`## Kapitelübersicht\n${lines}`);
  }

  return parts.join('\n\n');
}

export function formatBookContext(bookContext?: BookContext, options?: FormatBookContextOptions): string {
  if (!bookContext) return '';
  const sections: string[] = [];
  // Add separator for clear visual distinction from preceding content
  sections.push('---\n\n# BUCHKONTEXT\n');
  if (bookContext.bookType) sections.push(`**Buchtyp:** ${bookContext.bookType}\n`);

  type ExcludableKey = 'genre' | 'worldLore' | 'seriesContext' | 'setting' | 'audience' | 'plot' | 'narrative' | 'style' | 'characters';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- preset types vary per entity, unified via formatForLLM
  const mappings: Array<{ key: ExcludableKey; preset: { formatForLLM: (...args: any[]) => string }; header: string }> = [
    { key: 'genre', preset: genrePreset, header: '## Genre' },
    { key: 'worldLore', preset: worldLorePreset, header: '## Weltlore' },
    { key: 'seriesContext', preset: otherEpisodesPreset, header: '## Serien-Kontext' },
    { key: 'setting', preset: settingPreset, header: '## Setting' },
    { key: 'audience', preset: audiencePreset, header: '## Zielgruppe' },
    { key: 'plot', preset: plotPreset, header: '## Plot' },
    { key: 'narrative', preset: narrativPreset, header: '## Narrativ' },
    { key: 'style', preset: stylePreset, header: '## Schreibstil' },
    { key: 'characters', preset: characterPreset, header: '## Charaktere' },
  ];

  mappings.forEach(({ key, preset, header }) => {
    // Skip if excluded
    if (options?.exclude?.includes(key)) return;

    const data = bookContext[key as keyof BookContext];
    if (data) {
      const formatted = formatEntity(data, preset, header);
      if (formatted.trim()) sections.push(formatted);
    }
  });

  // Story concept fallback for concept-based books (whiteboard-story, story-spark)
  if (bookContext.storyConcept) {
    const conceptFormatted = formatStoryConcept(bookContext.storyConcept);
    if (conceptFormatted.trim()) {
      sections.push(conceptFormatted);
    }
  }

  return sections.join('\n\n');
}

// ========================================================================
// WRITING GUIDANCE BUILDER - Two-level display: Global + Scene-specific
// ========================================================================

/**
 * Input data for building writing guidance
 */
export interface WritingInstructionsInput {
  narrative?: any;
  style?: any;
  beat?: SectionBeat;
  bookType?: string;
  locale?: 'de' | 'en';
}

/**
 * Global writing guidance - from Narrative/Style or BookType defaults
 * These apply to the ENTIRE book
 */
export interface GlobalWritingGuidance {
  pacing: string;
  detailLevel: string;
  emotionalRange: string;
  sceneApproach: string;
  proseConstraints: string;
  toneGuardrails: string;
}

/**
 * Scene-specific overrides - from Beat
 * These apply ONLY to this scene and take priority over global
 */
export interface SceneWritingOverrides {
  pacing?: string;
  detailLevel?: string;
  emotionalTone?: string;
  sceneApproach?: string;
  sceneFocus?: string;
  proseStyle?: string;
}

/**
 * Source tracking for global values
 */
export type GlobalSource = 'narrative' | 'style' | 'bookType';

/**
 * Two-level resolved writing guidance
 * Shows BOTH global and scene levels for transparent LLM instruction
 */
export interface ResolvedWritingGuidance {
  global: GlobalWritingGuidance;
  globalSources: {
    pacing: GlobalSource;
    detailLevel: GlobalSource;
    emotionalRange: GlobalSource;
    sceneApproach: GlobalSource;
    proseConstraints: GlobalSource;
    toneGuardrails: GlobalSource;
  };
  scene: SceneWritingOverrides;
  hasBeatOverrides: boolean;
  context: {
    hasNarrative: boolean;
    hasStyle: boolean;
    bookType?: string;
  };
}

/**
 * @deprecated Use ResolvedWritingGuidance instead for two-level display
 * Kept for backwards compatibility
 */
export interface ResolvedWritingDimensions {
  scenePacing: string;
  sceneDetailLevel: string;
  sceneEmotionalTone: string;
  sceneApproach: string;
  sceneFocus: string;
  sceneProseStyle: string;
  proseConstraints: string;
  toneGuardrails: string;
  sources: {
    scenePacing: 'beat' | 'narrative' | 'style' | 'default';
    sceneDetailLevel: 'beat' | 'narrative' | 'style' | 'default';
    sceneEmotionalTone: 'beat' | 'narrative' | 'style' | 'default';
    sceneApproach: 'beat' | 'narrative' | 'style' | 'default';
    sceneFocus: 'beat' | 'narrative' | 'style' | 'default';
    sceneProseStyle: 'beat' | 'narrative' | 'style' | 'default';
    proseConstraints: 'beat' | 'narrative' | 'style' | 'default';
    toneGuardrails: 'beat' | 'narrative' | 'style' | 'default';
  };
}

/**
 * Resolves writing guidance into TWO separate levels:
 * - Global: from Narrative/Style OR BookType defaults
 * - Scene: from Beat (only if beat has explicit values)
 *
 * This allows the LLM to see BOTH levels for transparent prioritization.
 */
export function resolveWritingGuidance(input: WritingInstructionsInput): ResolvedWritingGuidance {
  const { narrative, style, beat, bookType, locale = 'de' } = input;
  const defaults = getStyleDefaults(bookType, locale);

  const narrativeDefaults = narrative?.writingDefaults;
  const styleDefaults = style?.emotionalDefaults;

  const hasNarrative = !!narrative;
  const hasStyle = !!style;

  // Helper to resolve global value with source tracking
  const resolveGlobal = (
    narrativeValue: string | undefined,
    styleValue: string | undefined,
    defaultValue: string,
    preferNarrative: boolean
  ): { value: string; source: GlobalSource } => {
    if (preferNarrative) {
      if (narrativeValue) return { value: narrativeValue, source: 'narrative' };
      if (styleValue) return { value: styleValue, source: 'style' };
    } else {
      if (styleValue) return { value: styleValue, source: 'style' };
      if (narrativeValue) return { value: narrativeValue, source: 'narrative' };
    }
    return { value: defaultValue, source: 'bookType' };
  };

  // Resolve global values (from Narrative/Style or defaults)
  const pacing = resolveGlobal(narrativeDefaults?.defaultPacing, undefined, defaults.global.defaultPacing, true);
  const detailLevel = resolveGlobal(narrativeDefaults?.defaultDetailLevel, undefined, defaults.global.defaultDetailLevel, true);
  const emotionalRange = resolveGlobal(undefined, styleDefaults?.defaultEmotionalRange, defaults.global.defaultEmotionalRange, false);
  const sceneApproach = resolveGlobal(narrativeDefaults?.defaultSceneApproach, undefined, defaults.global.defaultSceneApproach, true);
  const proseConstraints = resolveGlobal(undefined, styleDefaults?.proseConstraints, defaults.global.proseConstraints, false);
  const toneGuardrails = resolveGlobal(undefined, styleDefaults?.toneGuardrails, defaults.global.toneGuardrails, false);

  // Scene overrides - ONLY include if beat has explicit values
  const scene: SceneWritingOverrides = {};
  if (beat?.scenePacing) scene.pacing = beat.scenePacing;
  if (beat?.sceneDetailLevel) scene.detailLevel = beat.sceneDetailLevel;
  if (beat?.sceneEmotionalTone) scene.emotionalTone = beat.sceneEmotionalTone;
  if (beat?.sceneApproach) scene.sceneApproach = beat.sceneApproach;
  if (beat?.sceneFocus) scene.sceneFocus = beat.sceneFocus;
  if (beat?.sceneProseStyle) scene.proseStyle = beat.sceneProseStyle;

  const hasBeatOverrides = Object.keys(scene).length > 0;

  return {
    global: {
      pacing: pacing.value,
      detailLevel: detailLevel.value,
      emotionalRange: emotionalRange.value,
      sceneApproach: sceneApproach.value,
      proseConstraints: proseConstraints.value,
      toneGuardrails: toneGuardrails.value,
    },
    globalSources: {
      pacing: pacing.source,
      detailLevel: detailLevel.source,
      emotionalRange: emotionalRange.source,
      sceneApproach: sceneApproach.source,
      proseConstraints: proseConstraints.source,
      toneGuardrails: toneGuardrails.source,
    },
    scene,
    hasBeatOverrides,
    context: {
      hasNarrative,
      hasStyle,
      bookType,
    },
  };
}

/**
 * @deprecated Use resolveWritingGuidance for two-level display
 * Resolves writing dimensions using the fallback hierarchy (legacy single-level)
 */
export function resolveWritingDimensions(input: WritingInstructionsInput): ResolvedWritingDimensions {
  const { narrative, style, beat, bookType, locale = 'de' } = input;
  const defaults = getStyleDefaults(bookType, locale);

  const narrativeDefaults = narrative?.writingDefaults;
  const styleDefaults = style?.emotionalDefaults;

  const resolve = <T extends string>(
    beatValue: T | undefined,
    globalValue: T | undefined,
    defaultValue: T,
    beatSource: 'beat',
    globalSource: 'narrative' | 'style'
  ): { value: T; source: 'beat' | 'narrative' | 'style' | 'default' } => {
    if (beatValue) return { value: beatValue, source: beatSource };
    if (globalValue) return { value: globalValue, source: globalSource };
    return { value: defaultValue, source: 'default' };
  };

  const scenePacing = resolve(beat?.scenePacing, narrativeDefaults?.defaultPacing, defaults.scene.scenePacing, 'beat', 'narrative');
  const sceneDetailLevel = resolve(beat?.sceneDetailLevel, narrativeDefaults?.defaultDetailLevel, defaults.scene.sceneDetailLevel, 'beat', 'narrative');
  const sceneEmotionalTone = resolve(beat?.sceneEmotionalTone, styleDefaults?.defaultEmotionalRange, defaults.scene.sceneEmotionalTone, 'beat', 'style');
  const sceneApproach = resolve(beat?.sceneApproach, narrativeDefaults?.defaultSceneApproach, defaults.scene.sceneApproach, 'beat', 'narrative');
  const sceneFocus = resolve(beat?.sceneFocus, undefined, defaults.scene.sceneFocus, 'beat', 'narrative');
  const sceneProseStyle = resolve(beat?.sceneProseStyle, styleDefaults?.proseStyle, defaults.scene.sceneProseStyle || 'wie global definiert', 'beat', 'style');
  const proseConstraints = resolve(undefined, styleDefaults?.proseConstraints, defaults.global.proseConstraints, 'beat', 'style');
  const toneGuardrails = resolve(undefined, styleDefaults?.toneGuardrails, defaults.global.toneGuardrails, 'beat', 'style');

  return {
    scenePacing: scenePacing.value,
    sceneDetailLevel: sceneDetailLevel.value,
    sceneEmotionalTone: sceneEmotionalTone.value,
    sceneApproach: sceneApproach.value,
    sceneFocus: sceneFocus.value,
    sceneProseStyle: sceneProseStyle.value,
    proseConstraints: proseConstraints.value,
    toneGuardrails: toneGuardrails.value,
    sources: {
      scenePacing: scenePacing.source,
      sceneDetailLevel: sceneDetailLevel.source,
      sceneEmotionalTone: sceneEmotionalTone.source,
      sceneApproach: sceneApproach.source,
      sceneFocus: sceneFocus.source,
      sceneProseStyle: sceneProseStyle.source,
      proseConstraints: proseConstraints.source,
      toneGuardrails: toneGuardrails.source,
    },
  };
}

/**
 * Formats writing instructions for DRAFT generation.
 * Shows BOTH global and scene levels for transparent LLM instruction.
 *
 * @param input - The input data containing narrative, style, beat, and bookType
 * @returns Formatted writing instructions string with two-level display
 */
export function formatWritingInstructions(input: WritingInstructionsInput): string {
  const { locale = 'de' } = input;
  const guidance = resolveWritingGuidance(input);

  if (locale === 'de') {
    return formatWritingGuidanceForDraftDe(guidance);
  }
  return formatWritingGuidanceForDraftEn(guidance);
}

/**
 * Formats writing guidance for BEAT generation.
 * Shows only GLOBAL level (since beat generates scene values).
 *
 * @param input - The input data containing narrative, style, and bookType (no beat)
 * @returns Formatted global writing guidance string
 */
export function formatWritingGuidanceForBeat(input: Omit<WritingInstructionsInput, 'beat'>): string {
  const { locale = 'de' } = input;
  const guidance = resolveWritingGuidance(input);

  if (locale === 'de') {
    return formatGlobalGuidanceForBeatDe(guidance);
  }
  return formatGlobalGuidanceForBeatEn(guidance);
}

// ========================================================================
// GERMAN FORMATTERS
// ========================================================================

function formatWritingGuidanceForDraftDe(guidance: ResolvedWritingGuidance): string {
  const { global, scene } = guidance;
  const sections: string[] = [];

  sections.push('# SCHREIB-ANWEISUNGEN');
  sections.push('');

  // Section 1: STYLE FOUNDATION (from Narrative/Style or defaults)
  sections.push('## STIL-FUNDAMENT (prägt den Charakter des gesamten Buches)');
  sections.push('');
  sections.push('Diese Werte definieren die durchgängige Stimme und Identität deiner Geschichte:');
  sections.push('');
  sections.push(`**Grundtempo:** ${global.pacing}`);
  sections.push(`**Grundlegende Detailtiefe:** ${global.detailLevel}`);
  sections.push(`**Emotionale Bandbreite:** ${global.emotionalRange}`);
  sections.push(`**Erzählhaltung:** ${global.sceneApproach}`);
  sections.push('');
  sections.push('**Stilistische Leitlinien:**');
  sections.push(`- Vermeiden: ${global.proseConstraints}`);
  sections.push(`- Bewahren: ${global.toneGuardrails}`);
  sections.push('');

  // Section 2: SCENE CHARACTER (from Beat - always present)
  sections.push('## SZENEN-CHARAKTER (verfeinert das Fundament für diesen Moment)');
  sections.push('');
  sections.push('*Der Beat definiert, wie sich diese spezifische Szene innerhalb des Stil-Fundaments entfaltet:*');
  sections.push('');
  if (scene.pacing) sections.push(`**Tempo dieser Szene:** ${scene.pacing}`);
  if (scene.detailLevel) sections.push(`**Detailtiefe hier:** ${scene.detailLevel}`);
  if (scene.emotionalTone) sections.push(`**Emotionaler Ton:** ${scene.emotionalTone}`);
  if (scene.sceneApproach) sections.push(`**Schreibansatz:** ${scene.sceneApproach}`);
  if (scene.sceneFocus) sections.push(`**Szenen-Fokus:** ${scene.sceneFocus}`);
  if (scene.proseStyle) sections.push(`**Prosa-Stil:** ${scene.proseStyle}`);
  sections.push('');

  // Section 3: INTEGRATION
  sections.push('## ZUSAMMENSPIEL');
  sections.push('');
  sections.push('Schreibe diese Szene so, dass beide Ebenen organisch zusammenwirken:');
  sections.push('');
  sections.push('1. Das **Stil-Fundament** bleibt als Grundcharakter spürbar - es ist die DNA der Geschichte');
  sections.push('2. Der **Szenen-Charakter** gestaltet den spezifischen Moment authentisch aus');
  sections.push('3. Die **stilistischen Leitlinien** geben den Rahmen vor, in dem sich beides entfaltet');
  sections.push('');
  sections.push('---');
  sections.push('');

  return sections.join('\n');
}

function formatGlobalGuidanceForBeatDe(guidance: ResolvedWritingGuidance): string {
  const { global } = guidance;
  const sections: string[] = [];

  sections.push('# GLOBALE SCHREIB-VORGABEN');
  sections.push('');
  sections.push('*Berücksichtige diese Vorgaben bei der Beat-Erstellung. Die szenen-spezifischen Felder (scenePacing, sceneDetailLevel, etc.) können diese globalen Werte für die jeweilige Szene anpassen.*');
  sections.push('');

  sections.push('## STIL-RICHTLINIEN');
  sections.push('');
  sections.push(`**Basis-Tempo:** ${global.pacing}`);
  sections.push(`**Basis-Detailtiefe:** ${global.detailLevel}`);
  sections.push(`**Emotionale Bandbreite:** ${global.emotionalRange}`);
  sections.push(`**Standard-Schreibansatz:** ${global.sceneApproach}`);
  sections.push('');
  sections.push('**Stil-Grenzen:**');
  sections.push(`- Zu vermeiden: ${global.proseConstraints}`);
  sections.push(`- Emotionale Leitplanken: ${global.toneGuardrails}`);
  sections.push('');
  sections.push('---');
  sections.push('');

  return sections.join('\n');
}

// ========================================================================
// ENGLISH FORMATTERS
// ========================================================================

function formatWritingGuidanceForDraftEn(guidance: ResolvedWritingGuidance): string {
  const { global, scene } = guidance;
  const sections: string[] = [];

  sections.push('# WRITING INSTRUCTIONS');
  sections.push('');

  // Section 1: STYLE FOUNDATION (from Narrative/Style or defaults)
  sections.push('## STYLE FOUNDATION (shapes the character of the entire book)');
  sections.push('');
  sections.push('These values define the consistent voice and identity of your story:');
  sections.push('');
  sections.push(`**Base Pacing:** ${global.pacing}`);
  sections.push(`**Base Detail Level:** ${global.detailLevel}`);
  sections.push(`**Emotional Range:** ${global.emotionalRange}`);
  sections.push(`**Narrative Approach:** ${global.sceneApproach}`);
  sections.push('');
  sections.push('**Stylistic Guidelines:**');
  sections.push(`- Avoid: ${global.proseConstraints}`);
  sections.push(`- Maintain: ${global.toneGuardrails}`);
  sections.push('');

  // Section 2: SCENE CHARACTER (from Beat - always present)
  sections.push('## SCENE CHARACTER (refines the foundation for this moment)');
  sections.push('');
  sections.push('*The beat defines how this specific scene unfolds within the style foundation:*');
  sections.push('');
  if (scene.pacing) sections.push(`**Pacing for this scene:** ${scene.pacing}`);
  if (scene.detailLevel) sections.push(`**Detail level here:** ${scene.detailLevel}`);
  if (scene.emotionalTone) sections.push(`**Emotional tone:** ${scene.emotionalTone}`);
  if (scene.sceneApproach) sections.push(`**Writing approach:** ${scene.sceneApproach}`);
  if (scene.sceneFocus) sections.push(`**Scene focus:** ${scene.sceneFocus}`);
  if (scene.proseStyle) sections.push(`**Prose style:** ${scene.proseStyle}`);
  sections.push('');

  // Section 3: INTEGRATION
  sections.push('## INTEGRATION');
  sections.push('');
  sections.push('Write this scene so both levels work together organically:');
  sections.push('');
  sections.push('1. The **style foundation** remains perceptible as the underlying character - it\'s the story\'s DNA');
  sections.push('2. The **scene character** authentically shapes this specific moment');
  sections.push('3. The **stylistic guidelines** provide the framework within which both unfold');
  sections.push('');
  sections.push('---');
  sections.push('');

  return sections.join('\n');
}

function formatGlobalGuidanceForBeatEn(guidance: ResolvedWritingGuidance): string {
  const { global } = guidance;
  const sections: string[] = [];

  sections.push('# GLOBAL WRITING GUIDELINES');
  sections.push('');
  sections.push('*Consider these guidelines when creating beats. The scene-specific fields (scenePacing, sceneDetailLevel, etc.) can adjust these global values for each scene.*');
  sections.push('');

  sections.push('## STYLE GUIDELINES');
  sections.push('');
  sections.push(`**Base Pacing:** ${global.pacing}`);
  sections.push(`**Base Detail Level:** ${global.detailLevel}`);
  sections.push(`**Emotional Range:** ${global.emotionalRange}`);
  sections.push(`**Default Writing Approach:** ${global.sceneApproach}`);
  sections.push('');
  sections.push('**Style Boundaries:**');
  sections.push(`- Avoid: ${global.proseConstraints}`);
  sections.push(`- Emotional Guardrails: ${global.toneGuardrails}`);
  sections.push('');
  sections.push('---');
  sections.push('');

  return sections.join('\n');
}

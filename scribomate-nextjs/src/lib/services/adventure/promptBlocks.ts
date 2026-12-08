/**
 * Adventure Prompt Blocks — locale-aware formatters for the shared
 * "book lore" context block that every adventure use-case prepends to
 * its prompt.
 *
 * Single source of truth: builds ONE big string from the
 * AdventureContextBundle (concept, characters, compressedSections,
 * sparkSeed) so each use-case only needs to inject `${bookLoreText}`
 * once at the top of its prompt.
 *
 * Languages: 'de' is the default; English mirrors the structure.
 */

import type { AdventureContextBundle } from './contextBundle';
import type {
  AdventureBookLore,
  AdventureSectionContext,
} from '@/shared/types/adventure.types';
import type { CharacterDetail } from '@/lib/voice/characterDetailsLoader';

export type AdventurePromptLocale = 'de' | 'en';

interface BookLoreSource {
  concept: AdventureContextBundle['concept'];
  sparkSeed: AdventureContextBundle['sparkSeed'];
  characters: CharacterDetail[];
  /** Structured section contexts from the Prep pipeline. */
  sectionContexts?: AdventureSectionContext[];
}

/**
 * Lowercase + strip a trailing parenthetical hint so display names match
 * regardless of whether the LLM appended "(Wasserkessel)" / "(Kettle)" to an
 * item name. Mirrors the normalisation in `skeletonValidator`'s
 * item-npc-name-collision check.
 */
function normalizeName(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Pre-filter items inside a section context to drop entries whose name
 * collides with a known book character (case-insensitive, parenthetical-
 * tolerant). The talking-object regression showed extract-section-context
 * routinely misclassifying sentient entities ("Der Pfeifer" — a talking
 * kettle) as items; this strips them out before the build-* prompts read
 * them, so the LLM never sees a phantom "item" with the same name as the
 * mentor NPC.
 *
 * Exported for unit tests; in normal flow always called through
 * `formatSectionContextForPrompt`.
 */
export function filterCharacterItemsFromSection(
  ctx: AdventureSectionContext,
  knownCharacterNames: Iterable<string>,
): AdventureSectionContext {
  const charNameSet = new Set<string>();
  for (const n of knownCharacterNames) {
    const norm = normalizeName(n);
    if (norm) charNameSet.add(norm);
  }
  // Also seed with any character listed inside the section itself — the
  // mining LLM occasionally also includes book characters as section
  // characters (correct), and items mirroring those names are duplicates.
  for (const c of ctx.characters) {
    const norm = normalizeName(c.name);
    if (norm) charNameSet.add(norm);
  }
  if (charNameSet.size === 0) return ctx;

  const cleanedItems = ctx.items.filter(
    (i) => !charNameSet.has(normalizeName(i.name)),
  );
  if (cleanedItems.length === ctx.items.length) return ctx;
  return { ...ctx, items: cleanedItems };
}

/**
 * Format ONE AdventureSectionContext as a dense, mining-ready prompt
 * block. Every field becomes an explicit labelled paragraph so the
 * downstream LLM can pluck out exactly the parts it needs:
 *
 *   - voiceSamples → verbatim dialogue lifted from the book
 *   - sensoryAnchors → location atmosphere details
 *   - diceMomentSeeds → DARE candidates for build-beats
 *   - knowledgeFacts → has-knowledge beat triggers
 *
 * This is the central "what the section is about" block re-used by:
 *   - extract-hooks prompt (knows the book inside out)
 *   - build-* prompts via formatBookLoreContext / formatBookLoreFromSkeleton
 *
 * `knownCharacterNames` (optional) drives the items[] pre-filter — pass
 * the surrounding book's character names so items that duplicate a
 * sentient entity ("Der Pfeifer") are stripped before rendering.
 */
export function formatSectionContextForPrompt(
  ctx: AdventureSectionContext,
  locale: AdventurePromptLocale,
  knownCharacterNames?: Iterable<string>,
): string {
  // Pre-filter items that collide with character names (deterministic
  // defense against extract-section-context misclassifying NPCs as items).
  if (knownCharacterNames) {
    ctx = filterCharacterItemsFromSection(ctx, knownCharacterNames);
  } else {
    // Even without external character names, drop items that mirror
    // characters mentioned in this same section block.
    ctx = filterCharacterItemsFromSection(ctx, []);
  }
  const idx = ctx.sectionOrder !== undefined ? ctx.sectionOrder : '?';
  const label = ctx.name ? `Abschnitt ${idx} — "${ctx.name}"` : `Abschnitt ${idx}`;
  const enLabel = ctx.name ? `Section ${idx} — "${ctx.name}"` : `Section ${idx}`;

  const parts: string[] = [];
  parts.push(`### ${locale === 'de' ? label : enLabel}`);

  // Plot + inner motivation
  parts.push(`${locale === 'de' ? 'Plot' : 'Plot'}: ${ctx.plotProgression}`);
  if (ctx.innerMotivation) {
    parts.push(
      `${locale === 'de' ? 'Innere Motivation' : 'Inner motivation'}: ${ctx.innerMotivation}`,
    );
  }

  // Mood arc
  if (ctx.startMood !== ctx.endMood) {
    parts.push(
      `${locale === 'de' ? 'Stimmung' : 'Mood'}: ${ctx.startMood} → ${ctx.endMood}` +
        (ctx.moodTransitionTrigger
          ? ` (${locale === 'de' ? 'Auslöser' : 'trigger'}: ${ctx.moodTransitionTrigger})`
          : ''),
    );
  } else {
    parts.push(`${locale === 'de' ? 'Stimmung' : 'Mood'}: ${ctx.startMood}`);
  }

  // Characters with verbatim voice samples
  if (ctx.characters.length > 0) {
    const charLines = ctx.characters.map((c) => {
      const head = `- ${c.name} (${c.role})`;
      const detail: string[] = [];
      if (c.actionInSection) {
        detail.push(`    ${locale === 'de' ? 'Aktion' : 'Action'}: ${c.actionInSection}`);
      }
      if (c.speakingStyle) {
        detail.push(
          `    ${locale === 'de' ? 'Sprechstil' : 'Speaking style'}: ${c.speakingStyle}`,
        );
      }
      if (c.voiceSamples.length > 0) {
        detail.push(
          `    ${locale === 'de' ? 'Dialog-Beispiele' : 'Dialogue samples'}:`,
        );
        for (const v of c.voiceSamples) {
          detail.push(`      • ${v}`);
        }
      }
      return detail.length > 0 ? `${head}\n${detail.join('\n')}` : head;
    });
    parts.push(
      `${locale === 'de' ? 'Charaktere' : 'Characters'}:\n${charLines.join('\n')}`,
    );
  }

  // Locations
  if (ctx.locations.length > 0) {
    const locLines = ctx.locations.map((l) => {
      const head = `- ${l.name}` + (l.atmosphere ? `: ${l.atmosphere}` : '');
      const detail: string[] = [];
      if (l.sensoryAnchors.length > 0) {
        detail.push(
          `    ${locale === 'de' ? 'Sinnesreize' : 'Sensory'}: ${l.sensoryAnchors.join('; ')}`,
        );
      }
      if (l.interactionHints.length > 0) {
        detail.push(
          `    ${locale === 'de' ? 'Mögliche Aktionen' : 'Possible actions'}: ${l.interactionHints.join('; ')}`,
        );
      }
      return detail.length > 0 ? `${head}\n${detail.join('\n')}` : head;
    });
    parts.push(`${locale === 'de' ? 'Orte' : 'Locations'}:\n${locLines.join('\n')}`);
  }

  // Items
  if (ctx.items.length > 0) {
    const itemLines = ctx.items.map((i) => {
      const head = `- ${i.name}` + (i.description ? `: ${i.description}` : '');
      const detail: string[] = [];
      if (i.purpose) {
        detail.push(`    ${locale === 'de' ? 'Zweck' : 'Purpose'}: ${i.purpose}`);
      }
      if (i.symbolism) {
        detail.push(`    ${locale === 'de' ? 'Symbolik' : 'Symbolism'}: ${i.symbolism}`);
      }
      return detail.length > 0 ? `${head}\n${detail.join('\n')}` : head;
    });
    parts.push(`Items:\n${itemLines.join('\n')}`);
  }

  // Adventure-specific mining
  if (ctx.diceMomentSeeds.length > 0) {
    parts.push(
      `${locale === 'de' ? 'Würfel-Momente' : 'Dice moments'}: ${ctx.diceMomentSeeds.join('; ')}`,
    );
  }
  if (ctx.combatPotential) {
    parts.push(
      `${locale === 'de' ? 'Konflikt-Potenzial' : 'Combat potential'}: ${ctx.combatPotential.opponent} — ${ctx.combatPotential.conflictNature}`,
    );
  }
  if (ctx.knowledgeFacts.length > 0) {
    parts.push(
      `${locale === 'de' ? 'Wissen/Fakten' : 'Knowledge facts'}: ${ctx.knowledgeFacts.join('; ')}`,
    );
  }

  // Themes & turning point
  if (ctx.themes.length > 0) {
    parts.push(`${locale === 'de' ? 'Themen' : 'Themes'}: ${ctx.themes.join(', ')}`);
  }
  if (ctx.emotionalTurningPoint) {
    parts.push(
      `${locale === 'de' ? 'Wendepunkt' : 'Turning point'}: ${ctx.emotionalTurningPoint}`,
    );
  }

  // Continuity
  if (ctx.setsUpForNext) {
    parts.push(
      `${locale === 'de' ? 'Setzt vor für' : 'Sets up for'}: ${ctx.setsUpForNext}`,
    );
  }
  if (ctx.paysBackFromPrevious) {
    parts.push(
      `${locale === 'de' ? 'Löst auf von' : 'Pays back from'}: ${ctx.paysBackFromPrevious}`,
    );
  }

  return parts.join('\n');
}

/**
 * Format the full book-lore context block. Returns an empty string when
 * `source` has no meaningful content (e.g. older books without concept).
 */
export function formatBookLoreContext(
  source: BookLoreSource,
  locale: AdventurePromptLocale,
): string {
  const parts: string[] = [];

  // ---- Header ----
  parts.push(locale === 'de' ? '═══ BUCH-WELT (MAXIMALKONTEXT) ═══' : '═══ BOOK WORLD (MAX CONTEXT) ═══');

  // ---- Genre ----
  const genre = source.concept?.genre;
  if (genre?.name || genre?.description) {
    parts.push(
      locale === 'de'
        ? `GENRE\n${[genre.name, genre.description].filter(Boolean).join(' — ')}`
        : `GENRE\n${[genre.name, genre.description].filter(Boolean).join(' — ')}`,
    );
  }

  // ---- Setting ----
  const setting = source.concept?.setting;
  if (setting && (setting.name || setting.atmosphere || setting.description || setting.visualAesthetic)) {
    const settingLines: string[] = [];
    if (setting.name) settingLines.push(`Name: ${setting.name}`);
    if (setting.atmosphere) {
      settingLines.push(locale === 'de' ? `Atmosphäre: ${setting.atmosphere}` : `Atmosphere: ${setting.atmosphere}`);
    }
    if (setting.description) {
      settingLines.push(locale === 'de' ? `Beschreibung: ${setting.description}` : `Description: ${setting.description}`);
    }
    if (setting.visualAesthetic) {
      settingLines.push(locale === 'de' ? `Visueller Stil: ${setting.visualAesthetic}` : `Visual style: ${setting.visualAesthetic}`);
    }
    parts.push(`${locale === 'de' ? 'WELT / SETTING' : 'WORLD / SETTING'}\n${settingLines.join('\n')}`);
  }

  // ---- Plot (premise + keyMoments) ----
  const plot = source.concept?.plot;
  if (plot?.premise || (plot?.keyMoments && plot.keyMoments.length > 0)) {
    const plotLines: string[] = [];
    if (plot.premise) {
      plotLines.push(locale === 'de' ? `Prämisse: ${plot.premise}` : `Premise: ${plot.premise}`);
    }
    if (plot.keyMoments && plot.keyMoments.length > 0) {
      plotLines.push(locale === 'de' ? 'Plot-Beats:' : 'Plot beats:');
      plot.keyMoments.forEach((m, i) => plotLines.push(`  ${i + 1}. ${m}`));
    }
    parts.push(`${locale === 'de' ? 'PLOT-OUTLINE' : 'PLOT OUTLINE'}\n${plotLines.join('\n')}`);
  }

  // ---- Section outlines (from concept) ----
  const conceptSections = source.concept?.sections;
  if (conceptSections && conceptSections.length > 0) {
    const sectionLines = conceptSections.map(
      (s) =>
        `  [${s.index}] ${s.title ?? '—'}${s.outline ? `: ${s.outline}` : ''}`,
    );
    parts.push(
      `${locale === 'de' ? 'SECTION-OUTLINES (Originalbuch)' : 'SECTION OUTLINES (original book)'}\n${sectionLines.join('\n')}`,
    );
  }

  // ---- Section-context blocks (post-prep, mining-rich) ----
  if (source.sectionContexts && source.sectionContexts.length > 0) {
    // Feed character names into the per-section formatter so items that
    // duplicate sentient entities are stripped before they hit the prompt.
    const charNames = source.characters.map((c) => c.name).filter(Boolean);
    const blocks = source.sectionContexts.map((ctx) =>
      formatSectionContextForPrompt(ctx, locale, charNames),
    );
    parts.push(
      `${locale === 'de' ? 'BUCH-INHALT (Adventure-Mining pro Abschnitt)' : 'BOOK CONTENT (adventure mining per section)'}\n${blocks.join('\n\n')}`,
    );
  }

  // ---- Narrative style ----
  const ns = source.concept?.narrativeStyle;
  if (ns && Object.values(ns).some((v) => v)) {
    const nsLines: string[] = [];
    if (ns.tone) nsLines.push(locale === 'de' ? `Ton: ${ns.tone}` : `Tone: ${ns.tone}`);
    if (ns.tense) nsLines.push(locale === 'de' ? `Zeit: ${ns.tense}` : `Tense: ${ns.tense}`);
    if (ns.perspective) {
      nsLines.push(locale === 'de' ? `Perspektive: ${ns.perspective}` : `Perspective: ${ns.perspective}`);
    }
    if (ns.linguisticStyle) {
      nsLines.push(locale === 'de' ? `Sprachstil: ${ns.linguisticStyle}` : `Linguistic style: ${ns.linguisticStyle}`);
    }
    if (ns.sentenceComplexity) {
      nsLines.push(
        locale === 'de' ? `Satzkomplexität: ${ns.sentenceComplexity}` : `Sentence complexity: ${ns.sentenceComplexity}`,
      );
    }
    if (ns.temporalStructure) {
      nsLines.push(
        locale === 'de' ? `Zeit-Struktur: ${ns.temporalStructure}` : `Temporal structure: ${ns.temporalStructure}`,
      );
    }
    if (ns.narrativeTechnique) {
      nsLines.push(
        locale === 'de' ? `Erzähltechnik: ${ns.narrativeTechnique}` : `Narrative technique: ${ns.narrativeTechnique}`,
      );
    }
    parts.push(`${locale === 'de' ? 'ERZÄHLSTIL' : 'NARRATIVE STYLE'}\n${nsLines.join('\n')}`);
  }

  // ---- Writing guidance ----
  const wg = source.concept?.writingGuidance;
  if (wg && (wg.avoidances || wg.descriptionDensity)) {
    const wgLines: string[] = [];
    if (wg.avoidances) {
      wgLines.push(locale === 'de' ? `Vermeiden: ${wg.avoidances}` : `Avoid: ${wg.avoidances}`);
    }
    if (wg.descriptionDensity) {
      wgLines.push(
        locale === 'de'
          ? `Beschreibungsdichte: ${wg.descriptionDensity}`
          : `Description density: ${wg.descriptionDensity}`,
      );
    }
    parts.push(`${locale === 'de' ? 'SCHREIB-RICHTLINIE' : 'WRITING GUIDANCE'}\n${wgLines.join('\n')}`);
  }

  // ---- Characters (full persona) ----
  if (source.characters.length > 0) {
    const charBlocks = source.characters.map((c) => formatCharacterBlock(c, locale));
    parts.push(
      `${locale === 'de' ? 'BUCH-CHARAKTERE (volle Persona — RE-USE wenn passend!)' : 'BOOK CHARACTERS (full persona — RE-USE when applicable!)'}\n${charBlocks.join('\n')}`,
    );
  }

  // ---- Spark seed ----
  const seed = source.sparkSeed;
  if (seed && (seed.childName || seed.childAge !== undefined || seed.derivedPitch)) {
    const seedLines: string[] = [];
    if (seed.childName) seedLines.push(locale === 'de' ? `Kindname: ${seed.childName}` : `Child name: ${seed.childName}`);
    if (typeof seed.childAge === 'number') {
      seedLines.push(locale === 'de' ? `Kindalter: ${seed.childAge}` : `Child age: ${seed.childAge}`);
    }
    if (seed.derivedPitch) {
      seedLines.push(locale === 'de' ? `Pitch: ${seed.derivedPitch}` : `Pitch: ${seed.derivedPitch}`);
    }
    parts.push(`${locale === 'de' ? 'PERSONALISIERUNG' : 'PERSONALIZATION'}\n${seedLines.join('\n')}`);
  }

  parts.push(
    locale === 'de'
      ? '═══ ENDE BUCH-WELT ═══\n'
      : '═══ END BOOK WORLD ═══\n',
  );

  // If only header + footer present, the bundle is empty → return ''.
  if (parts.length <= 2) return '';

  return parts.join('\n\n');
}

/**
 * Format the persisted `AdventureSkeleton.bookLore` block for the
 * PLAY-TURN prompt. Mirrors `formatBookLoreContext` but reads from the
 * skeleton-time snapshot rather than the live ContextBundle.
 */
export function formatBookLoreFromSkeleton(
  bookLore: AdventureBookLore | undefined,
  locale: AdventurePromptLocale,
): string {
  if (!bookLore) return '';
  const parts: string[] = [];

  parts.push(locale === 'de' ? '═══ BUCH-WELT (Runtime) ═══' : '═══ BOOK WORLD (Runtime) ═══');

  if (bookLore.genre?.name || bookLore.genre?.description) {
    parts.push(
      `GENRE\n${[bookLore.genre.name, bookLore.genre.description].filter(Boolean).join(' — ')}`,
    );
  }

  if (bookLore.setting) {
    const lines: string[] = [];
    if (bookLore.setting.name) lines.push(`Name: ${bookLore.setting.name}`);
    if (bookLore.setting.atmosphere) {
      lines.push(locale === 'de' ? `Atmosphäre: ${bookLore.setting.atmosphere}` : `Atmosphere: ${bookLore.setting.atmosphere}`);
    }
    if (bookLore.setting.description) {
      lines.push(locale === 'de' ? `Beschreibung: ${bookLore.setting.description}` : `Description: ${bookLore.setting.description}`);
    }
    if (lines.length > 0) {
      parts.push(`${locale === 'de' ? 'SETTING' : 'SETTING'}\n${lines.join('\n')}`);
    }
  }

  if (bookLore.narrativeStyle) {
    const ns = bookLore.narrativeStyle;
    const lines: string[] = [];
    if (ns.tone) lines.push(locale === 'de' ? `Ton: ${ns.tone}` : `Tone: ${ns.tone}`);
    if (ns.perspective) {
      lines.push(locale === 'de' ? `Perspektive: ${ns.perspective}` : `Perspective: ${ns.perspective}`);
    }
    if (ns.linguisticStyle) {
      lines.push(locale === 'de' ? `Sprachstil: ${ns.linguisticStyle}` : `Linguistic style: ${ns.linguisticStyle}`);
    }
    if (ns.sentenceComplexity) {
      lines.push(locale === 'de' ? `Satzkomplexität: ${ns.sentenceComplexity}` : `Sentence complexity: ${ns.sentenceComplexity}`);
    }
    if (lines.length > 0) {
      parts.push(`${locale === 'de' ? 'ERZÄHLSTIL' : 'NARRATIVE STYLE'}\n${lines.join('\n')}`);
    }
  }

  if (bookLore.writingGuidance) {
    const wg = bookLore.writingGuidance;
    const lines: string[] = [];
    if (wg.avoidances) {
      lines.push(locale === 'de' ? `Vermeiden: ${wg.avoidances}` : `Avoid: ${wg.avoidances}`);
    }
    if (lines.length > 0) {
      parts.push(`${locale === 'de' ? 'SCHREIB-RICHTLINIE' : 'WRITING GUIDANCE'}\n${lines.join('\n')}`);
    }
  }

  if (bookLore.themes && bookLore.themes.length > 0) {
    parts.push(`${locale === 'de' ? 'THEMEN' : 'THEMES'}\n${bookLore.themes.join(', ')}`);
  }

  if (bookLore.characters && bookLore.characters.length > 0) {
    const lines = bookLore.characters.map((c) => {
      const head = `- ${c.id}: "${c.name?.[locale] ?? c.name?.de ?? '?'}"${
        c.role ? ` (${c.role[locale] ?? c.role.de ?? ''})` : ''
      }${c.isProtagonist ? ' [PROTAGONIST]' : ''}`;
      const detail: string[] = [];
      if (c.species) detail.push(`    ${locale === 'de' ? 'Spezies' : 'Species'}: ${c.species}`);
      if (c.traits && c.traits.length > 0) {
        detail.push(`    ${locale === 'de' ? 'Wesenszüge' : 'Traits'}: ${c.traits.join(', ')}`);
      }
      if (c.speakingStyle) {
        detail.push(
          `    ${locale === 'de' ? 'Sprechstil' : 'Speaking style'}: ${c.speakingStyle[locale] ?? c.speakingStyle.de ?? ''}`,
        );
      }
      return detail.length > 0 ? `${head}\n${detail.join('\n')}` : head;
    });
    parts.push(
      `${locale === 'de' ? 'BUCH-CHARAKTERE (volle Persona — Dialog-Konsistenz!)' : 'BOOK CHARACTERS (full persona — dialog consistency!)'}\n${lines.join('\n')}`,
    );
  }

  if (bookLore.sectionContexts && bookLore.sectionContexts.length > 0) {
    // Mirror the items-vs-NPCs filter applied during build (skeleton-time
    // formatter). Uses persisted character display names.
    const charNames = (bookLore.characters ?? [])
      .map((c) => c.name?.[locale] ?? c.name?.de ?? c.name?.en ?? '')
      .filter(Boolean);
    const blocks = bookLore.sectionContexts.map((ctx) =>
      formatSectionContextForPrompt(ctx, locale, charNames),
    );
    parts.push(
      `${locale === 'de' ? 'BUCH-INHALT (Adventure-Mining pro Abschnitt)' : 'BOOK CONTENT (adventure mining per section)'}\n${blocks.join('\n\n')}`,
    );
  }

  if (bookLore.narrativeFraming) {
    parts.push(
      `${locale === 'de' ? 'PLOT-VERHÄLTNIS' : 'PLOT FRAMING'}\n${bookLore.narrativeFraming}${
        bookLore.narrativeFraming === 'what-if'
          ? locale === 'de'
            ? ' (alternative Realität — NPCs sind in einer Parallel-Variante)'
            : ' (alternate reality — NPCs are in a parallel variant)'
          : bookLore.narrativeFraming === 'side-quest'
            ? locale === 'de'
              ? ' (Lücke in der Buch-Handlung — NPCs kennen Buch-Ereignisse bis dahin)'
              : ' (gap in book plot — NPCs know book events up to this point)'
            : locale === 'de'
              ? ' (nach dem Buch — NPCs erinnern sich an Buch-Ereignisse)'
              : ' (after the book — NPCs remember book events)'
      }`,
    );
  }

  parts.push(locale === 'de' ? '═══ ENDE BUCH-WELT ═══\n' : '═══ END BOOK WORLD ═══\n');

  if (parts.length <= 2) return '';

  return parts.join('\n\n');
}

function formatCharacterBlock(c: CharacterDetail, locale: AdventurePromptLocale): string {
  const id = c.entityId ?? c.name;
  const role = c.role ? ` (${c.role})` : '';
  const protag = c.isProtagonist ? (locale === 'de' ? ' [PROTAGONIST]' : ' [PROTAGONIST]') : '';
  const speciesAgeGender = [c.species, c.age, c.gender].filter(Boolean).join(', ');

  const lines: string[] = [`- ${id}: "${c.name}"${role}${protag}`];
  if (speciesAgeGender) {
    lines.push(`    ${locale === 'de' ? 'Profil' : 'Profile'}: ${speciesAgeGender}`);
  }
  if (c.traits && c.traits.length > 0) {
    lines.push(`    ${locale === 'de' ? 'Wesenszüge' : 'Traits'}: ${c.traits.join(', ')}`);
  }
  if (c.speakingStyle) {
    lines.push(`    ${locale === 'de' ? 'Sprechstil' : 'Speaking style'}: ${c.speakingStyle}`);
  }
  if (c.description) {
    lines.push(`    ${locale === 'de' ? 'Beschreibung' : 'Description'}: ${c.description}`);
  }
  if (c.appearance) {
    lines.push(`    ${locale === 'de' ? 'Aussehen' : 'Appearance'}: ${c.appearance}`);
  }
  return lines.join('\n');
}

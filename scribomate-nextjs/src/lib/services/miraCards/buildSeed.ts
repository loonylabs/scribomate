/**
 * Mira Cards — Structured Seed Builder.
 *
 * Builds the `derivedPitch` text that flows as the first user-message into the
 * Whiteboard brainstorm conversation. The seed primes the entire downstream
 * pipeline (brainstorm + concept-extractor + section-writer) by giving each
 * archetype its own clearly-labelled block plus a short instruction telling
 * the LLM how to treat that archetype.
 *
 * Block layout (each block only rendered when applicable; the German block
 * labels are the literal headings in the seed text, glossed in parentheses):
 *
 *   [BLOCK 0] ‼️ WICHTIG (important) — Freeform user-mandate (optional)
 *   [BLOCK 1] Erzähl-Auftrag (narration brief) — the child is the main character
 *   [BLOCK 2] Kern-Setup (core setup) — quick overview of chosen cast
 *   [BLOCK 3] Begleit-Hauptfigur (companion lead) — hero-card persona (always for chosen hero)
 *   [BLOCK 4] Welt & Schauplatz (world & setting) — setting-card description
 *   [BLOCK 5] Auslöser & Konflikt (trigger & conflict) — conflict-card hooks
 *   [BLOCK 6] Gegenstand (object) — object-card as magical TOOL, not a character
 *   [BLOCK 7] Tugend (virtue) — virtue as an inner quality, not a personified figure
 *   [BLOCK 8] Lore-Schimmer (lore shimmer) — optional injected shimmer card
 *
 * The Whiteboard system messages are NOT modified — all instructional priming
 * happens here, inside the first user message.
 */

import cardsData from '@/lib/data/mira-cards/cards.json';
import type {
  Card,
  CardPersona,
  MiraSeed,
  Pitch,
} from '@/lib/api/schemas/miraCards.schemas';

type Locale = 'de' | 'en';

const CARDS = (cardsData as { cards: Card[] }).cards;
const CARDS_BY_ID = new Map<string, Card>(CARDS.map((c) => [c.id, c]));

export function findCard(cardId: string): Card | null {
  return CARDS_BY_ID.get(cardId) ?? null;
}

// =============================================================================
// PUBLIC API
// =============================================================================

export interface BuildSeedCommon {
  seed: MiraSeed;
  injectedCardId: string | null;
}

export interface BuildTonightSeedArgs extends BuildSeedCommon {
  pitch: Pitch;
}

export type BuildBuilderSeedArgs = BuildSeedCommon;

/** Tonight mode — pitch carries hero/setting/conflict + i18n title + blurb. */
export function buildTonightSeed(args: BuildTonightSeedArgs): string {
  const { seed, pitch, injectedCardId } = args;
  return assembleSeed({
    locale: seed.bookLanguage,
    freeformPrompt: seed.tonight?.freeformPrompt,
    childName: seed.childName,
    childAge: seed.childAge,
    heroId: pitch.requires.hero,
    settingId: pitch.requires.setting,
    conflictId: pitch.requires.conflict,
    pitchTitle: pitch.i18n[seed.bookLanguage].title,
    pitchBlurb: pitch.i18n[seed.bookLanguage].blurb,
    injectedCardId,
  });
}

/** Builder mode — user picked hero/setting/conflict (+ optional object/virtue). */
export function buildBuilderSeed(args: BuildBuilderSeedArgs): string {
  const { seed, injectedCardId } = args;
  const builder = seed.builder!;
  return assembleSeed({
    locale: seed.bookLanguage,
    freeformPrompt: builder.freeformPrompt,
    childName: seed.childName,
    childAge: seed.childAge,
    heroId: builder.heroId,
    settingId: builder.settingId,
    conflictId: builder.conflictId,
    objectId: builder.optionalObjectId,
    virtueId: builder.optionalVirtueId,
    injectedCardId,
  });
}

// =============================================================================
// ASSEMBLY
// =============================================================================

interface AssembleArgs {
  locale: Locale;
  freeformPrompt?: string;
  childName: string;
  childAge: number;
  heroId: string;
  settingId: string;
  conflictId: string;
  objectId?: string;
  virtueId?: string;
  pitchTitle?: string;
  pitchBlurb?: string;
  injectedCardId: string | null;
}

function assembleSeed(args: AssembleArgs): string {
  const childName = args.childName.trim();
  const parts: string[] = [];

  const ff = args.freeformPrompt?.trim();
  if (ff) parts.push(buildWichtigBlock(ff, args.locale));

  parts.push(buildErzaehlAuftragBlock(childName, args.childAge, args.locale));

  parts.push(
    buildKernSetupBlock({
      locale: args.locale,
      heroId: args.heroId,
      settingId: args.settingId,
      conflictId: args.conflictId,
      objectId: args.objectId,
      virtueId: args.virtueId,
      pitchTitle: args.pitchTitle,
      pitchBlurb: args.pitchBlurb,
      childName,
    }),
  );

  const heroBlock = buildHeroBlock(args.heroId, childName, args.locale);
  if (heroBlock) parts.push(heroBlock);

  const settingBlock = buildSettingBlock(args.settingId, args.locale);
  if (settingBlock) parts.push(settingBlock);

  const conflictBlock = buildConflictBlock(args.conflictId, args.locale);
  if (conflictBlock) parts.push(conflictBlock);

  if (args.objectId) {
    const objBlock = buildObjectBlock(args.objectId, childName, args.locale);
    if (objBlock) parts.push(objBlock);
  }

  if (args.virtueId) {
    const virtueBlock = buildVirtueBlock(args.virtueId, childName, args.locale);
    if (virtueBlock) parts.push(virtueBlock);
  }

  if (args.injectedCardId) {
    const schimmer = buildLoreSchimmerBlock(args.injectedCardId, args.locale);
    if (schimmer) parts.push(schimmer);
  }

  return parts.join('\n\n');
}

// =============================================================================
// BLOCK BUILDERS
// =============================================================================

export function buildWichtigBlock(freeformPrompt: string, locale: Locale): string {
  if (locale === 'en') {
    return [
      `‼️ IMPORTANT — DIRECT INSTRUCTION FROM THE STORYTELLER`,
      ``,
      `This input comes directly from the person creating the story and takes`,
      `priority over all other instructions in this seed. It must be honoured:`,
      ``,
      `> "${freeformPrompt}"`,
      ``,
      `(This instruction is the single most important guideline for this story.)`,
    ].join('\n');
  }
  return [
    `‼️ WICHTIG — DIREKTE ANWEISUNG VOM ERZÄHLER`,
    ``,
    `Diese Eingabe stammt direkt vom Geschichtenerstellenden und hat Vorrang`,
    `vor allen anderen Anweisungen in diesem Seed. Sie ist unbedingt zu`,
    `berücksichtigen:`,
    ``,
    `> „${freeformPrompt}"`,
    ``,
    `(Diese Anweisung ist die wichtigste Vorgabe für diese Geschichte.)`,
  ].join('\n');
}

export function buildErzaehlAuftragBlock(
  childName: string,
  childAge: number,
  locale: Locale,
): string {
  if (locale === 'en') {
    return [
      `[BLOCK 1] Storytelling assignment`,
      ``,
      `Story for: ${childName}, age ${childAge}.`,
      `${childName} is the main character and the identification-anchor of this`,
      `story — everything is told from their experience.`,
      `Their form/species inside the story is open: they may appear as a child,`,
      `as a small being fitting the world (e.g. a young dragon in a dragon-wood),`,
      `as an animal, etc. The world of the story decides.`,
    ].join('\n');
  }
  return [
    `[BLOCK 1] Erzähl-Auftrag`,
    ``,
    `Geschichte für: ${childName}, ${childAge} Jahre.`,
    `${childName} ist die Hauptfigur und der Identifikations-Anker der Geschichte —`,
    `alles wird aus ${childName}s Erlebenswelt erzählt.`,
    `${childName}s Form/Spezies in der Geschichte ist offen: ${childName} kann als Kind`,
    `auftreten, als kleines Wesen passend zur Welt (z.B. junge Drachin im`,
    `Drachenwald), als Tier usw. Die Welt der Geschichte entscheidet.`,
  ].join('\n');
}

interface KernSetupArgs {
  locale: Locale;
  heroId: string;
  settingId: string;
  conflictId: string;
  objectId?: string;
  virtueId?: string;
  pitchTitle?: string;
  pitchBlurb?: string;
  childName: string;
}

export function buildKernSetupBlock(args: KernSetupArgs): string {
  const { locale, childName } = args;
  const hero = findCard(args.heroId);
  const setting = findCard(args.settingId);
  const conflict = findCard(args.conflictId);
  const obj = args.objectId ? findCard(args.objectId) : null;
  const virtue = args.virtueId ? findCard(args.virtueId) : null;

  const heroName = hero?.i18n[locale].name ?? args.heroId;
  const settingName = setting?.i18n[locale].name ?? args.settingId;
  const conflictName = conflict?.i18n[locale].name ?? args.conflictId;

  const lines: string[] = [];
  if (locale === 'en') {
    lines.push(`[BLOCK 2] Core setup (chosen by the child — REQUIRED elements)`);
    lines.push(``);
    lines.push(`- Central figure next to ${childName}: ${heroName}`);
    lines.push(`- Setting: ${settingName}`);
    lines.push(`- Trigger / conflict: ${conflictName}`);
    if (obj) lines.push(`- Object: ${obj.i18n[locale].name}`);
    if (virtue) lines.push(`- Virtue: ${virtue.i18n[locale].name}`);
    if (args.pitchTitle) {
      lines.push(`- Pitch (title + blurb): ${args.pitchTitle} — ${args.pitchBlurb}`);
    }
    lines.push(``);
    lines.push(
      `The story takes place in this setup, with these figures, around this trigger.`,
    );
    return lines.join('\n');
  }

  lines.push(`[BLOCK 2] Kern-Setup (vom Kind gewählt — PFLICHT-Elemente)`);
  lines.push(``);
  lines.push(`- Zentrale Figur neben ${childName}: ${heroName}`);
  lines.push(`- Schauplatz: ${settingName}`);
  lines.push(`- Auslöser / Konflikt: ${conflictName}`);
  if (obj) lines.push(`- Gegenstand: ${obj.i18n[locale].name}`);
  if (virtue) lines.push(`- Tugend: ${virtue.i18n[locale].name}`);
  if (args.pitchTitle) {
    lines.push(`- Pitch (Titel + Untertitel): ${args.pitchTitle} — ${args.pitchBlurb}`);
  }
  lines.push(``);
  lines.push(
    `Die Geschichte spielt in diesem Setup, mit diesen Figuren und um diesen Auslöser.`,
  );
  return lines.join('\n');
}

/** [BLOCK 3] Begleit-Hauptfigur — the hero card. */
export function buildHeroBlock(
  heroId: string,
  childName: string,
  locale: Locale,
): string | null {
  const card = findCard(heroId);
  if (!card) return null;
  const persona = card.i18n[locale].persona;
  const heading = card.i18n[locale].name;
  const pronounSuffix = persona?.pronoun ? ` (${persona.pronoun})` : '';

  const personaLines = personaFieldLines(persona, locale);

  if (locale === 'en') {
    return [
      `[BLOCK 3] Companion main character (the chosen Hero)`,
      ``,
      `The following figure is the central companion next to ${childName} and a`,
      `full character in their own right — speaks, feels, holds dialogue. The`,
      `details below shape voice and behaviour. They serve inner coherence;`,
      `NOT every detail must be mentioned explicitly in the story.`,
      ``,
      `- ${heading}${pronounSuffix}`,
      ...personaLines,
    ].join('\n');
  }
  return [
    `[BLOCK 3] Begleit-Hauptfigur (gewählter Held)`,
    ``,
    `Die folgende Figur ist der zentrale Begleiter neben ${childName} und ein`,
    `eigenständiger Charakter — spricht, fühlt, führt Dialog. Die Details unten`,
    `prägen Stimme und Verhalten der Figur. Sie dienen der inneren Stimmigkeit;`,
    `NICHT jedes Detail muss in der Geschichte explizit erwähnt werden.`,
    ``,
    `- ${heading}${pronounSuffix}`,
    ...personaLines,
  ].join('\n');
}

/** [BLOCK 4] Welt & Schauplatz — the setting card. */
export function buildSettingBlock(
  settingId: string,
  locale: Locale,
): string | null {
  const card = findCard(settingId);
  if (!card) return null;
  const persona = card.i18n[locale].persona;
  const heading = card.i18n[locale].name;

  const personaLines = personaFieldLines(persona, locale);

  if (locale === 'en') {
    return [
      `[BLOCK 4] World & Setting`,
      ``,
      `The following place is the world the story unfolds in. Its qualities are`,
      `atmospheric: they define mood, sound and light of the location. The`,
      `setting is NOT a character — it is the backdrop. Use these details to`,
      `colour the scenes; not every detail must surface explicitly.`,
      ``,
      `- ${heading}`,
      ...personaLines,
    ].join('\n');
  }
  return [
    `[BLOCK 4] Welt & Schauplatz`,
    ``,
    `Der folgende Ort ist die Welt der Geschichte. Seine Eigenschaften sind`,
    `atmosphärisch — sie definieren Stimmung, Geräusche und Licht des`,
    `Schauplatzes. Der Ort ist KEINE Figur, sondern Hintergrund-Wirklichkeit.`,
    `Nutze die Details, um die Szenen zu färben; nicht jede Eigenschaft muss`,
    `explizit erwähnt werden.`,
    ``,
    `- ${heading}`,
    ...personaLines,
  ].join('\n');
}

/** [BLOCK 5] Auslöser & Konflikt — the conflict card. */
export function buildConflictBlock(
  conflictId: string,
  locale: Locale,
): string | null {
  const card = findCard(conflictId);
  if (!card) return null;
  const persona = card.i18n[locale].persona;
  const heading = card.i18n[locale].name;

  const personaLines = personaFieldLines(persona, locale);

  if (locale === 'en') {
    return [
      `[BLOCK 5] Trigger & Conflict`,
      ``,
      `The following trigger is the hook of the story and the starting point of`,
      `brainstorming — a rough idea, not a fixed brief, and not a character. The`,
      `story may interpret the trigger freely, paraphrase it, and translate it`,
      `into a concrete scene. "Strength" describes how the conflict resolves or`,
      `shows itself again; "Quirk" describes what makes it hard. These hints`,
      `shape the dramaturgy; not every detail must be named directly.`,
      ``,
      `- ${heading}`,
      ...personaLines,
    ].join('\n');
  }
  return [
    `[BLOCK 5] Auslöser & Konflikt`,
    ``,
    `Der folgende Auslöser ist der Aufhänger der Geschichte und der Auftakt`,
    `fürs Brainstorming — eine grobe Idee, keine feste Vorgabe und keine Figur.`,
    `Die Geschichte darf den Auslöser frei interpretieren, in eigene Worte`,
    `fassen und in eine konkrete Szene übersetzen. „Stärke" beschreibt, wie`,
    `der Konflikt sich löst oder wieder zeigt; „Eigenheit" beschreibt, was ihn`,
    `schwer macht. Diese Hinweise prägen die Dramaturgie; nicht jedes Detail`,
    `muss direkt benannt werden.`,
    ``,
    `- ${heading}`,
    ...personaLines,
  ].join('\n');
}

/**
 * [BLOCK 6] Gegenstand — the object card as a magical tool.
 * Object cards are NOT characters, do NOT speak, do NOT hold dialogue.
 */
export function buildObjectBlock(
  objectId: string,
  childName: string,
  locale: Locale,
): string | null {
  const card = findCard(objectId);
  if (!card) return null;
  const persona = card.i18n[locale].persona;
  const heading = card.i18n[locale].name;

  const personaLines = personaFieldLines(persona, locale);

  if (locale === 'en') {
    return [
      `[BLOCK 6] Object (magical tool — NOT a character)`,
      ``,
      `The following item is a magical TOOL, not a figure. It has a proper`,
      `name and magical properties, but: it does NOT speak, holds NO`,
      `dialogue, has NO independent feelings. ${childName} or the companion`,
      `carries and USES it. If the description below talks about "behaviour"`,
      `(lights, shuts, jams, fades), that is the magic of the object — not`,
      `its personality. Reference it as an object, never as a speaking figure.`,
      ``,
      `- ${heading}`,
      ...personaLines,
    ].join('\n');
  }
  return [
    `[BLOCK 6] Gegenstand (magisches Werkzeug — KEINE Figur)`,
    ``,
    `Der folgende Gegenstand ist ein magisches WERKZEUG, keine Figur. Er hat`,
    `einen Eigennamen und magische Eigenschaften, aber: er spricht NICHT,`,
    `führt KEINEN Dialog, hat KEINE eigenständigen Gefühle. ${childName} oder`,
    `der Begleiter trägt und BENUTZT ihn. Wenn die Beschreibung unten von`,
    `„Verhalten" spricht (leuchtet, verschließt sich, klemmt, verblasst), ist`,
    `das die Magie des Gegenstands — nicht seine Persönlichkeit. Referenziere`,
    `ihn als Gegenstand, niemals als sprechende Figur.`,
    ``,
    `- ${heading}`,
    ...personaLines,
  ].join('\n');
}

/**
 * [BLOCK 7] Tugend — an inner quality, not a personified figure.
 */
export function buildVirtueBlock(
  virtueId: string,
  childName: string,
  locale: Locale,
): string | null {
  const card = findCard(virtueId);
  if (!card) return null;
  const persona = card.i18n[locale].persona;
  const heading = card.i18n[locale].name;

  const personaLines = personaFieldLines(persona, locale);

  if (locale === 'en') {
    return [
      `[BLOCK 7] Virtue (inner quality, NOT a personified figure)`,
      ``,
      `The following virtue is an inner quality lived out through the story —`,
      `NOT a character that appears in scenes. The story should SHOW how`,
      `${childName} or the companion develops this quality through their`,
      `actions. Do NOT personify the virtue as a figure with a body. Naming`,
      `the virtue explicitly is optional; embodying it is the point.`,
      ``,
      `- ${heading}`,
      ...personaLines,
    ].join('\n');
  }
  return [
    `[BLOCK 7] Tugend (innere Qualität — KEINE personifizierte Figur)`,
    ``,
    `Die folgende Tugend ist eine innere Qualität, die im Verlauf der`,
    `Geschichte gelebt wird — KEINE Figur, die auftritt. Die Geschichte soll`,
    `ZEIGEN, wie ${childName} oder der Begleiter diese Qualität durch sein`,
    `Handeln entwickelt. Personifiziere die Tugend NICHT als Figur mit Körper.`,
    `Die explizite Nennung des Tugendnamens ist optional; das Verkörpern ist`,
    `der Punkt.`,
    ``,
    `- ${heading}`,
    ...personaLines,
  ].join('\n');
}

/**
 * [BLOCK 8] Lore-Schimmer — optional injected shimmer card.
 */
export function buildLoreSchimmerBlock(
  injectedCardId: string,
  locale: Locale,
): string | null {
  const card = findCard(injectedCardId);
  if (!card) return null;
  const i18n = card.i18n[locale];
  const bio = i18n.persona?.bio ?? i18n.whisper;
  if (!bio) return null;

  if (locale === 'en') {
    return [
      `[BLOCK 8] Lore-Shimmer (subtle, optional)`,
      ``,
      `In the background of this world another element exists. It may appear`,
      `incidentally — a fleeting mention, a shadow at the edge, a sound in the`,
      `distance, a trace left behind. It is NOT a cast member, has NO dialogue`,
      `scene and NO plot role.`,
      ``,
      `- ${i18n.name}: ${bio}`,
    ].join('\n');
  }
  return [
    `[BLOCK 8] Lore-Schimmer (subtil, optional einweben)`,
    ``,
    `Im Hintergrund dieser Welt existiert ein weiteres Element. Es darf beiläufig`,
    `auftauchen — als flüchtige Erwähnung, ein Schatten am Rand, ein Geräusch in`,
    `der Ferne, eine zurückgelassene Spur. Es ist KEIN Cast-Member, hat KEINE`,
    `Dialogszene und KEINE Plot-Rolle.`,
    ``,
    `- ${i18n.name}: ${bio}`,
  ].join('\n');
}

// =============================================================================
// HELPERS
// =============================================================================

/** Renders the bio/strength/weakness lines that follow a card heading. */
function personaFieldLines(
  persona: CardPersona | undefined,
  locale: Locale,
): string[] {
  if (!persona) return [];
  const bioLabel = locale === 'en' ? 'Bio' : 'Hintergrund';
  const strengthLabel = locale === 'en' ? 'Strength' : 'Stärke';
  const weaknessLabel = locale === 'en' ? 'Quirk' : 'Eigenheit';
  return [
    `    ${bioLabel}: ${persona.bio}`,
    `    ${strengthLabel}: ${persona.strength}`,
    `    ${weaknessLabel}: ${persona.weakness}`,
  ];
}

export type { Card };

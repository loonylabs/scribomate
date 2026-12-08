/**
 * Hint Templates — i18n-aware text renderer for HintStep concrete + spoiler.
 *
 * Pure module: no i18next runtime, no React. The walkthroughEngine calls
 * `renderHintTexts(...)` at build-time AND at runtime; both contexts need
 * the same deterministic output without depending on the client i18n bundle.
 *
 * Templates are defined in TypeScript directly (DE + EN per verb) and
 * interpolate display names that the engine resolves from the skeleton.
 *
 * Two-stage hint:
 *   Stage 1 (concrete) — prosaic "what to achieve":
 *     `[<location>: ]<verb-phrase>[, <purpose-clause>].`
 *   Stage 2 (spoiler) — concrete + mechanical UI instruction
 *   ("press <UI verb> and pick <target>"):
 *     `<concrete> Drücke „<UI-verb>" und wähle <target>.`
 *
 * UI verb labels mirror VERB_META in AdventureGameShell (single source of
 * truth is the UI; this map is the mechanical echo for the hint renderer).
 * When the renderer can't synthesise a UI instruction (e.g. GO_TO has no
 * verb stamp), spoiler falls back to the informative blocked-reason.
 */

import type { LocaleString, NPCStatus } from '@/shared/types/adventure.types';

type HintVerb = 'GO_TO' | 'LOOK' | 'TALK' | 'TAKE' | 'GIVE' | 'USE' | 'DARE' | 'COMBAT-WIN';

export interface HintTextInput {
  verb: HintVerb;
  /** True when the action targets `__player_self__`. */
  isSelf?: boolean;
  /** Kind of the underlying dare — drives DARE verb-phrase variant. */
  dareKind?: 'minigame' | 'dice';
  targets: {
    /** Location to display as prefix. Caller decides when to set this. */
    locationName?: string;
    /** Item being USEd (USE <itemName> on <interactableName>). */
    itemName?: string;
    /** Item being TAKEn (TAKE <targetItem>). */
    targetItem?: string;
    interactableName?: string;
    npcName?: string;
    /** True when DARE is on a combat opponent. */
    combat?: boolean;
  };
  /**
   * What this action delivers — drives the ", um …" ("in order to …")
   * purpose-clause in concrete. Built from the walkthrough's MissingTarget so
   * the player sees stage 1 with full intent.
   */
  purpose?:
    | { kind: 'item'; itemName: string }
    | { kind: 'knowledge'; summary: string }
    | { kind: 'npc-status'; npcName: string; status: NPCStatus };
  blocked: {
    kind:
      | 'missing-item'
      | 'missing-knowledge'
      | 'missing-npc-status'
      | 'wrong-location'
      | 'combat-pending'
      | 'beat-trigger';
    targetName?: string;
    extraInfo?: string;
  };
}

interface RenderedTexts {
  concrete: LocaleString;
  spoiler: LocaleString;
}

const FALLBACK = '…';

const NPC_STATUS_DE: Record<string, string> = {
  friendly: 'freundlich',
  neutral: 'neutral',
  hostile: 'feindselig',
  defeated: 'besiegt',
  gone: 'verschwunden',
};
const NPC_STATUS_EN: Record<string, string> = {
  friendly: 'friendly',
  neutral: 'neutral',
  hostile: 'hostile',
  defeated: 'defeated',
  gone: 'gone',
};

/**
 * UI verb labels — mirror of `VERB_META` in
 * `src/app/adventure/[adventureId]/AdventureGameShell.tsx`.
 * Change there → mirror here.
 */
const UI_VERB_DE: Record<HintVerb, string | null> = {
  LOOK: 'Schau an',
  TALK: 'Sprich mit',
  TAKE: 'Nimm',
  GIVE: 'Gib',
  USE: 'Nutze',
  DARE: 'Wage es',
  'COMBAT-WIN': 'Wage es',
  GO_TO: null,
};
const UI_VERB_EN: Record<HintVerb, string | null> = {
  LOOK: 'Look at',
  TALK: 'Talk to',
  TAKE: 'Take',
  GIVE: 'Give',
  USE: 'Use',
  DARE: 'Dare',
  'COMBAT-WIN': 'Dare',
  GO_TO: null,
};

export function renderHintTexts(input: HintTextInput): RenderedTexts {
  const hasPurpose = !!input.purpose;
  const concrete: LocaleString = {
    de: renderConcrete(input, 'de'),
    en: renderConcrete(input, 'en'),
  };
  const tailDe = renderSpoilerTail(input, 'de', hasPurpose);
  const tailEn = renderSpoilerTail(input, 'en', hasPurpose);
  const spoiler: LocaleString = {
    de: combineSpoiler(concrete.de ?? '', tailDe),
    en: combineSpoiler(concrete.en ?? '', tailEn),
  };
  return { concrete, spoiler };
}

function renderConcrete(input: HintTextInput, locale: 'de' | 'en'): string {
  const verbPhrase = renderVerbPhrase(input, locale);
  const purposeClause = renderPurpose(input.purpose, locale);
  // Location-prefix only for verbs where the verb-phrase doesn't already
  // name the location. GO_TO IS the location, so prefixing it duplicates
  // ("Bibliothek: Gehe zu Bibliothek.", "Library: go to Library."). Same for COMBAT-WIN which is
  // resolved through makeCombatHint with the opponent's location already
  // implied.
  const skipPrefix = input.verb === 'GO_TO';
  const locPrefix = !skipPrefix && input.targets.locationName
    ? formatLocPrefix(input.targets.locationName, locale)
    : '';
  const body = purposeClause
    ? `${verbPhrase}, ${purposeClause}`
    : verbPhrase;
  return `${locPrefix}${body}.`;
}

function formatLocPrefix(loc: string, _locale: 'de' | 'en'): string {
  return `${loc}: `;
}

function renderVerbPhrase(input: HintTextInput, locale: 'de' | 'en'): string {
  const { verb, isSelf, targets, dareKind } = input;
  const item = targets.itemName ?? FALLBACK;
  const take = targets.targetItem ?? FALLBACK;
  const ix = targets.interactableName ?? FALLBACK;
  const npc = targets.npcName ?? FALLBACK;
  if (locale === 'de') {
    switch (verb) {
      case 'GO_TO': return `Gehe zu "${targets.locationName ?? FALLBACK}"`;
      case 'LOOK': return isSelf ? 'Schau in dich hinein' : `Sieh dir ${ix} genauer an`;
      case 'TAKE': return `Nimm ${take}`;
      case 'TALK':
        if (isSelf) return 'Sprich mit dir selbst';
        return `Sprich mit ${npc}`;
      case 'GIVE': return `Gib ${item} an ${npc}`;
      case 'USE':
        if (isSelf) return `Benutze ${item} an dir selbst`;
        return `Benutze ${item} mit ${ix}`;
      case 'DARE':
        if (targets.combat) return `Kämpfe gegen ${npc}`;
        if (isSelf) {
          if (dareKind === 'dice') return 'Würfle gegen dich selbst';
          if (dareKind === 'minigame') return 'Stell dich einer inneren Herausforderung';
          return 'Wage etwas an dir selbst';
        }
        return `Wage etwas an ${ix}`;
      case 'COMBAT-WIN':
        return `Kämpfe gegen ${npc}`;
    }
  } else {
    switch (verb) {
      case 'GO_TO': return `Go to ${targets.locationName ?? FALLBACK}`;
      case 'LOOK': return isSelf ? 'Look inside yourself' : `Look at ${ix}`;
      case 'TAKE': return `Take ${take}`;
      case 'TALK':
        if (isSelf) return 'Talk to yourself';
        return `Talk to ${npc}`;
      case 'GIVE': return `Give ${item} to ${npc}`;
      case 'USE':
        if (isSelf) return `Use ${item} on yourself`;
        return `Use ${item} with ${ix}`;
      case 'DARE':
        if (targets.combat) return `Fight ${npc}`;
        if (isSelf) {
          if (dareKind === 'dice') return 'Roll the dice against yourself';
          if (dareKind === 'minigame') return 'Take on an inner challenge';
          return 'Dare something on yourself';
        }
        return `Dare something on ${ix}`;
      case 'COMBAT-WIN':
        return `Fight ${npc}`;
    }
  }
}

function renderPurpose(
  purpose: HintTextInput['purpose'],
  locale: 'de' | 'en',
): string | null {
  if (!purpose) return null;
  if (locale === 'de') {
    switch (purpose.kind) {
      case 'knowledge':
        return `um zu erkennen: ${stripTrailingPunctuation(purpose.summary)}`;
      case 'item':
        return `um ${purpose.itemName} zu erhalten`;
      case 'npc-status': {
        const adj = NPC_STATUS_DE[purpose.status];
        if (!adj) return null;
        if (purpose.status === 'defeated') return `um ${purpose.npcName} zu besiegen`;
        if (purpose.status === 'gone') return `damit ${purpose.npcName} verschwindet`;
        return `um ${purpose.npcName} ${adj} zu stimmen`;
      }
    }
  } else {
    switch (purpose.kind) {
      case 'knowledge':
        return `to discover: ${stripTrailingPunctuation(purpose.summary)}`;
      case 'item':
        return `to obtain ${purpose.itemName}`;
      case 'npc-status': {
        const adj = NPC_STATUS_EN[purpose.status];
        if (!adj) return null;
        if (purpose.status === 'defeated') return `to defeat ${purpose.npcName}`;
        if (purpose.status === 'gone') return `to make ${purpose.npcName} leave`;
        return `to make ${purpose.npcName} ${adj}`;
      }
    }
  }
}

/**
 * Spoiler tail = preferred: a concrete UI instruction (verb stamp + target chip),
 * fallback: the informative blocked-reason. GO_TO has no verb stamp, so it
 * always falls back to the location reason.
 */
function renderSpoilerTail(
  input: HintTextInput,
  locale: 'de' | 'en',
  hasPurpose: boolean,
): string {
  const ui = renderUIInstruction(input, locale);
  if (ui) return ui;
  // GO_TO concrete already names the location ("Gehe zu \"Schulgarten\".",
  // "go to the school garden"), so the wrong-location block-reason
  // ("Du musst zuerst nach … gelangen.", "you first have to get to …")
  // would only repeat it.
  if (input.verb === 'GO_TO') return '';
  return renderBlockReason(input.blocked, locale, hasPurpose) ?? '';
}

function renderUIInstruction(input: HintTextInput, locale: 'de' | 'en'): string | null {
  const verbLabel = (locale === 'de' ? UI_VERB_DE : UI_VERB_EN)[input.verb];
  if (!verbLabel) return null;
  const { verb, isSelf, targets } = input;

  if (locale === 'de') {
    if (verb === 'USE') {
      if (!targets.itemName) return null;
      const second = isSelf ? 'dich selbst' : targets.interactableName;
      if (!second) return null;
      return `Drücke „${verbLabel}", wähle ${targets.itemName}, dann ${second}.`;
    }
    if (verb === 'GIVE') {
      if (!targets.itemName || !targets.npcName) return null;
      return `Drücke „${verbLabel}", wähle ${targets.itemName}, dann ${targets.npcName}.`;
    }
    if (isSelf) {
      return `Drücke „${verbLabel}" und wähle dich selbst.`;
    }
    const target = pickSingleTarget(input);
    if (!target) return null;
    return `Drücke „${verbLabel}" und wähle ${target}.`;
  } else {
    if (verb === 'USE') {
      if (!targets.itemName) return null;
      const second = isSelf ? 'yourself' : targets.interactableName;
      if (!second) return null;
      return `Press "${verbLabel}", pick ${targets.itemName}, then ${second}.`;
    }
    if (verb === 'GIVE') {
      if (!targets.itemName || !targets.npcName) return null;
      return `Press "${verbLabel}", pick ${targets.itemName}, then ${targets.npcName}.`;
    }
    if (isSelf) {
      return `Press "${verbLabel}" and pick yourself.`;
    }
    const target = pickSingleTarget(input);
    if (!target) return null;
    return `Press "${verbLabel}" and pick ${target}.`;
  }
}

function pickSingleTarget(input: HintTextInput): string | undefined {
  const { verb, targets } = input;
  switch (verb) {
    case 'TAKE': return targets.targetItem;
    case 'TALK': return targets.npcName;
    case 'LOOK': return targets.interactableName;
    case 'DARE': return targets.combat ? targets.npcName : targets.interactableName;
    case 'COMBAT-WIN': return targets.npcName;
    default: return undefined;
  }
}

function renderBlockReason(
  blocked: HintTextInput['blocked'],
  locale: 'de' | 'en',
  hasPurpose: boolean,
): string | null {
  const name = blocked.targetName ?? FALLBACK;
  if (locale === 'de') {
    switch (blocked.kind) {
      case 'missing-item':
        return hasPurpose
          ? `Diesen Gegenstand brauchst du noch.`
          : `Du brauchst ${name}, um weiterzukommen.`;
      case 'missing-knowledge':
        return hasPurpose
          ? 'Genau diese Erkenntnis fehlt dir noch.'
          : 'Dir fehlt noch eine Erkenntnis.';
      case 'missing-npc-status': {
        const statusDe = blocked.extraInfo ? NPC_STATUS_DE[blocked.extraInfo] ?? blocked.extraInfo : '?';
        return hasPurpose
          ? `${name} ist dafür noch nicht ${statusDe}.`
          : `${name} muss erst ${statusDe} werden.`;
      }
      case 'wrong-location':
        return `Du musst zuerst nach "${name}" gelangen.`;
      case 'combat-pending':
        return `Der Kampf gegen ${name} ist noch nicht entschieden.`;
      case 'beat-trigger':
        return null;
    }
  } else {
    switch (blocked.kind) {
      case 'missing-item':
        return hasPurpose
          ? `That item is what you still need.`
          : `You need ${name} to proceed.`;
      case 'missing-knowledge':
        return hasPurpose
          ? 'That insight is exactly what you still need.'
          : 'You still need to discover something.';
      case 'missing-npc-status': {
        const statusEn = blocked.extraInfo ? NPC_STATUS_EN[blocked.extraInfo] ?? blocked.extraInfo : '?';
        return hasPurpose
          ? `${name} is not ${statusEn} yet.`
          : `${name} must become ${statusEn} first.`;
      }
      case 'wrong-location':
        return `You first need to reach ${name}.`;
      case 'combat-pending':
        return `The fight against ${name} is not over yet.`;
      case 'beat-trigger':
        return null;
    }
  }
}

function stripTrailingPunctuation(s: string): string {
  return s.replace(/[.!?。…]+$/u, '').trim();
}

function combineSpoiler(concrete: string, tail: string): string {
  if (!tail) return concrete;
  return `${concrete} ${tail}`;
}

/**
 * Adventure Mini-Games — Pool Registry + Filter
 *
 * Central registry of all 10 mini-games with metadata. The Build-LLM is
 * given a pre-filtered subset of this pool based on the adventure's genre,
 * themes, target age, and (for build-beats) combat-suitability. The LLM
 * never sees the full global registry — Filter is in code, not prompt.
 *
 * Used by:
 *   - build-interactables.usecase.ts (DARE → mini-game selection)
 *   - build-beats.usecase.ts (COMBAT-beat mini-game selection)
 *   - skeletonPostProcessor.ts (validate selected kind is in available pool)
 */

import type { MiniGameKind, MiniGameContentClass } from '@/shared/types/adventure.minigames.types';
import type { AdventureGenre } from '@/shared/types/adventure.types';

// ============================================================================
// MiniGameMetadata — what the LLM sees per available game
// ============================================================================

export interface MiniGameMetadata {
  kind: MiniGameKind;
  contentClass: MiniGameContentClass;
  /**
   * Display-friendly label, shown to LLM only (player-facing label comes
   * from i18n via adventure.minigames.<camelCase>.title).
   */
  label: string;
  /** Short prose description of the game mechanic — shown to LLM. */
  description: string;
  /**
   * When the build-LLM should pick this game over others. Specific cues
   * about scene-type, action-type, narrative-moment.
   */
  whenToUse: string;
  /**
   * Genre-affinity tags. Empty array OR includes 'universal' means available
   * for all genres. Otherwise the adventure's genre must match at least one
   * tag (substring match against AdventureGenre allowed for flexibility).
   */
  genreAffinity: ReadonlyArray<string>;
  /** Minimum player age — adventures below this age never see this game. */
  ageMin: number;
  /**
   * Skill axis — used for variety-balancing in the prompt ("try to mix
   * memory, logic, reflex across the adventure").
   */
  skillType: 'memory' | 'logic' | 'reflex' | 'wit' | 'reaction';
  /**
   * Whether this game is suitable for COMBAT-beats. Combat needs games that
   * can be played quickly and repeatedly (build-beats requires e.g. 2-3
   * successes). Long narrative games like insult-duel are combat-suitable;
   * meditative games like deduction are not.
   */
  combatSuitable: boolean;
}

// ============================================================================
// ENABLED_GAMES — explicit production whitelist
// ============================================================================
//
// A mini-game is shown to the build-LLM, picked into skeletons, and offered
// in the player UI ONLY if its kind is in this set. Everything else is
// invisible to the LLM and the runtime pool — by design, so we can roll out
// games incrementally.
//
// New games are default-OFF: add them here only after they're verified
// playable in the sandbox + UX-reviewed.
//
// NOTE: Existing skeletons that already reference a now-disabled game are
// NOT retroactively blocked — the runtime play-path reads from the stored
// skeleton, not from this whitelist. The whitelist gates BUILD-time, not
// PLAY-time.

export const ENABLED_GAMES: ReadonlySet<MiniGameKind> = new Set<MiniGameKind>([
  'simon-says',
  'pendulum-strike',
  'number-cracker',
  'wire-fix',
  'frequency-scan',
  'deduction',
  'insult-duel',
  'imperius-resist',
  'rune-trace',
  'pipe-routing',
  'crank-pump',
  'whisper-listen',
  'lockbox-dial',
]);

export function isMiniGameEnabled(kind: MiniGameKind): boolean {
  return ENABLED_GAMES.has(kind);
}

// ============================================================================
// MINIGAME_REGISTRY — single source of truth
// ============================================================================

export const MINIGAME_REGISTRY: Record<MiniGameKind, MiniGameMetadata> = {
  // ---------------------------------------------------------------------------
  // Wave 1 — Class A/B/C reference impls (Phase 1)
  // ---------------------------------------------------------------------------
  'simon-says': {
    kind: 'simon-says',
    contentClass: 'B',
    label: 'Simon Says',
    description:
      'Player memorizes a 3-5 step sequence of colored buttons (length scales with difficulty), then repeats the sequence by tapping in order.',
    whenToUse:
      'Memory/observation challenges: watching a secret-code being entered, memorizing the order of footprints, recalling a song or chant.',
    genreAffinity: ['universal'],
    ageMin: 7,
    skillType: 'memory',
    combatSuitable: true, // works as quick "trade-blows" mini-game in COMBAT
  },
  'pendulum-strike': {
    kind: 'pendulum-strike',
    contentClass: 'A',
    label: 'Präzisionsschlag (Pendulum)',
    description:
      'A pendulum swings left-right above a sweet-spot zone. Player taps when the pendulum is in the zone. Difficulty = required streak (easy=2, medium=3, hard=4 successive hits without missing).',
    whenToUse:
      'Timing-critical actions: striking an enemy at the right moment, dropping a rock on a guard, catching a thrown rope.',
    genreAffinity: ['heroic-quest', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: true,
  },
  'number-cracker': {
    kind: 'number-cracker',
    contentClass: 'B',
    label: 'Zahlenknacker',
    description:
      '3-digit code lock. Player enters 3 digits per attempt; engine reveals per digit whether the guess was too high, too low, or correct. Limited tries (easy=6, medium=4, hard=3).',
    whenToUse:
      'Lock-picking, safe-cracking, decoding numeric sequences, calibrating an old machine.',
    genreAffinity: ['mystery', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'wire-fix': {
    kind: 'wire-fix',
    contentClass: 'B',
    label: 'Kabel flicken',
    description:
      '4 cables on the left, 4 sockets on the right. Player must draw the correct connections. Difficulty controls the number of allowed attempts before failing.',
    whenToUse:
      'Mechanical/electrical repairs, defusing a device, rewiring a control panel, untangling ropes.',
    genreAffinity: ['mystery', 'treasure-hunt', 'heroic-quest'],
    ageMin: 10,
    skillType: 'logic',
    combatSuitable: false,
  },
  deduction: {
    kind: 'deduction',
    contentClass: 'C',
    label: 'Schlussfolgerung',
    description:
      'Player is shown a question about a clue they already gathered. Engine displays 3 candidate texts — one is the actual KnowledgeFact, two are plausible distractors generated at build-time.',
    whenToUse:
      'Detective moments where player must recall and apply a specific clue, interrogations, presenting evidence. Requires at least one KnowledgeFact already gained in the adventure.',
    genreAffinity: ['mystery'],
    ageMin: 9,
    skillType: 'logic',
    combatSuitable: false,
  },
  // ---------------------------------------------------------------------------
  // Wave 2 — Skill games (Phase 4)
  // ---------------------------------------------------------------------------
  'frequency-scan': {
    kind: 'frequency-scan',
    contentClass: 'B',
    label: 'Frequenzscanner',
    description:
      'Slider sweeps left-right hunting invisible sweet-spots. Geiger-counter-style needle deflects as the player closes in; while parked in the zone the needle pulses amber↔red to signal "hold!". Must hold inside the zone for 3s to lock a spot, then a new spot is picked. 4/6/8 spots in sequence by difficulty, hard time-limit 60s.',
    whenToUse:
      'Tuning a radio, scanning for hidden signals, dowsing for water, calibrating a sensor across multiple frequencies or coordinates.',
    genreAffinity: ['mystery', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: false,
  },
  'button-mash': {
    kind: 'button-mash',
    contentClass: 'A',
    label: 'Kraftakt (Hold & Release)',
    description:
      'Hold-and-Release: Power-Meter fills while button held, player releases at the sweet-spot. 1-3 rounds per difficulty (easy=1, medium=2, hard=3). Mobile-first single-touch mechanic.',
    whenToUse:
      'Brute-force moments: pushing a heavy stone, drawing a bow, lifting a portcullis, breaking a chain.',
    genreAffinity: ['heroic-quest'],
    ageMin: 7,
    skillType: 'reflex',
    combatSuitable: true,
  },
  // ---------------------------------------------------------------------------
  // Wave 3 — Wit games (Phase 5)
  // ---------------------------------------------------------------------------
  'insult-duel': {
    kind: 'insult-duel',
    contentClass: 'C',
    label: 'Beleidigungsfechten',
    description:
      'Verbal duel à la Monkey Island. Opponent throws an insult, player picks the correct comeback among 4 candidates under time-pressure. Length per difficulty: easy=3, medium=5, hard=7 exchanges. Wrong/late choice = the player takes the hit.',
    whenToUse:
      'Confrontations with cocky/comedic opponents, pirate-style stand-offs, social-duel scenes, witty trolls or judges. Place at a hotspot DARE, NOT on a COMBAT beat — the combat-counter mechanic (requiredSuccesses × maxAttempts) does not match a one-shot 3-7 exchange flow.',
    genreAffinity: ['comedy', 'comedy-snark', 'treasure-hunt'],
    ageMin: 10,
    skillType: 'wit',
    // Class C games carry per-DARE content (exchanges / recipes / fact-distractors)
    // that doesn't naturally repeat across combat-attempts. Restrict to
    // single-shot DAREs on Interactables / playerSelf, not COMBAT.
    combatSuitable: false,
  },
  'voodoo-recipe': {
    kind: 'voodoo-recipe',
    contentClass: 'C',
    label: 'Voodoo-Rezept',
    description:
      'Cryptic recipe asks for 3 items ("etwas das stinkt, etwas das leuchtet, etwas von einem Toten"). Player drags 3 items from their inventory into the cauldron. Correct trio = success.',
    whenToUse:
      'Magic potions, alchemy, item-combination puzzles, ritual scenes. Requires 3 items reachable-by-this-beat that match the cryptic description.',
    genreAffinity: ['comedy', 'mystery', 'heroic-quest'],
    ageMin: 9,
    skillType: 'logic',
    combatSuitable: false,
  },
  // ---------------------------------------------------------------------------
  // Welle 2a — Class A (Pure Code Random)
  // ---------------------------------------------------------------------------
  'imperius-resist': {
    kind: 'imperius-resist',
    contentClass: 'A',
    label: 'Willenstest',
    description:
      'Anti-Simon: signals light up to be tapped (normal pulse), but trap signals (different colour/pulse) must NOT be tapped. 6/8/10 signals by difficulty, 2/3/4 of them traps. Impulse-control mechanic.',
    whenToUse:
      'Mind-control resistance, hypnosis breaks, willpower tests, magical compulsion, "do not press the red button" moments. Also fits comedic temptation-and-restraint gags.',
    genreAffinity: ['mystery', 'heroic-quest', 'comedy', 'comedy-snark'],
    ageMin: 7,
    skillType: 'reflex',
    combatSuitable: true,
  },
  'sword-parry': {
    kind: 'sword-parry',
    contentClass: 'A',
    label: 'Klingen-Parade',
    description:
      'Direction-counter: opponent telegraphs a swing direction (up/down/left/right arrow); player must swipe in the OPPOSITE direction to parry. 3/4/5 swings with 1.2s/0.9s/0.6s wind-up.',
    whenToUse:
      'Sword fights, melee duels, parry-counter combat sequences, fencing moments, lightsaber-style stand-offs.',
    genreAffinity: ['heroic-quest', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: true,
  },
  'lockbox-dial': {
    kind: 'lockbox-dial',
    contentClass: 'A',
    label: 'Tresorschloss',
    description:
      'Classic combination lock — radial dial. Player presses and drags around a 0-40 ring to rotate the indicator, then releases. Release on the green target tick clears the position and advances. Easy: ±1 tolerance (3 numbers count). Medium/hard: exact target only. 6/8/10 stages in sequence (easy/medium/hard) with per-stage time 5s/4s/3s. Timeout = stage failed but the next target still appears.',
    whenToUse:
      'Safe-cracking, heist moments, locked chests, vault dials, mechanical code locks.',
    genreAffinity: ['treasure-hunt', 'mystery'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: false,
  },
  'valve-pressure': {
    kind: 'valve-pressure',
    contentClass: 'A',
    label: 'Druckventil',
    description:
      'Math optimization: reach a target pressure value using limited button clicks of +A/-B/+C. 5/7/9 clicks max by difficulty. Overshoot = overheat = fail. Smart use of available operations wins.',
    whenToUse:
      'Pressure-regulation moments, repairing old machines, balancing energies, calibrating gauges.',
    genreAffinity: ['heroic-quest', 'mystery', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'rune-trace': {
    kind: 'rune-trace',
    contentClass: 'A',
    label: 'Runen-Pfad',
    description:
      'Touch-path tracing: player drags finger along a glyph waypoint sequence (4/6/8 waypoints). Must pass each in order without lifting. Lift or wrong order = fail.',
    whenToUse:
      'Magic glyphs, rune activation, spell casting via gesture, ancient sigils, energy flow.',
    genreAffinity: ['heroic-quest', 'mystery'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: true,
  },
  'stealth-step': {
    kind: 'stealth-step',
    contentClass: 'A',
    label: 'Schleichschritt',
    description:
      'Anti-mash rhythm: tap to step, but interval must stay in a steady BPM band (too fast = loud noise, too slow = caught). 6/8/10 steps in target band by difficulty.',
    whenToUse:
      'Stealth approaches, sneaking past guards, avoiding squeaky floorboards, careful infiltration.',
    genreAffinity: ['mystery', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'reflex',
    combatSuitable: false,
  },
  'pipe-routing': {
    kind: 'pipe-routing',
    contentClass: 'A',
    label: 'Rohr-Routing',
    description:
      '5×5 grid with rotatable pipe segments (straight + elbow). Player rotates pieces by tapping to align a 10/15/20-cell solution path (easy/medium/hard) within a 60s timer. On easy, correctly-rotated cells light green; medium/hard hide the hint.',
    whenToUse:
      'Pipe systems, energy conduits, plumbing repair, escape-route puzzles via tunnels.',
    genreAffinity: ['heroic-quest', 'mystery', 'treasure-hunt'],
    ageMin: 7,
    skillType: 'logic',
    combatSuitable: false,
  },
  'crank-pump': {
    kind: 'crank-pump',
    contentClass: 'A',
    label: 'Pumpen-Kurbel',
    description:
      'Multi-stage sustained rhythm: energy bar decays constantly; gentle taps keep it in the target band. Hold 3s in band → band shifts up or down → re-adjust → repeat. 2/4/6 stages (easy/medium/hard). Overheat = fail.',
    whenToUse:
      'Pumping water, cranking a generator, sustained effort, keeping a fire alive, ongoing physical exertion.',
    genreAffinity: ['heroic-quest'],
    ageMin: 7,
    skillType: 'reflex',
    combatSuitable: true,
  },
  // ---------------------------------------------------------------------------
  // Welle 2a — Class B (Code Random + optional narrativeHook)
  // ---------------------------------------------------------------------------
  'circuit-switches': {
    kind: 'circuit-switches',
    contentClass: 'B',
    label: 'Sicherungskasten',
    description:
      '5-7 toggle switches; engine picks the target on/off pattern. Player flips switches until pattern matches. Hint (logic-rule like "only primes" or "symmetric") comes via narrativeHook.',
    whenToUse:
      'Repairing electrical panels, restoring power, defusing circuits, unlocking secret rooms via switch combos.',
    genreAffinity: ['mystery', 'heroic-quest'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'wordle-cipher': {
    kind: 'wordle-cipher',
    contentClass: 'B',
    label: 'Wort-Chiffre',
    description:
      '5-letter word guessing with green/yellow/gray feedback (like Wordle). Word drawn from a locale-specific dictionary; tries 6/5/4 by difficulty. Sprachspezifisch — nur DE+EN unterstützt.',
    whenToUse:
      'Linguistic puzzles, ancient inscriptions decoded letter-by-letter, password discovery, code-breaking by elimination.',
    genreAffinity: ['treasure-hunt', 'mystery'],
    ageMin: 10,
    skillType: 'logic',
    combatSuitable: false,
  },
  'whisper-listen': {
    kind: 'whisper-listen',
    contentClass: 'B',
    label: 'Lauschen',
    description:
      'Visual-frequency-pattern game (audio-free, asset-free). Engine displays an animated "waveform" pattern; player picks the matching candidate out of 3-4. 1/2/3 rounds by difficulty.',
    whenToUse:
      'Eavesdropping moments, listening for signals, identifying voices/sounds, frequency matching — but rendered visually as wave-shape pattern (no audio required).',
    genreAffinity: ['mystery'],
    ageMin: 8,
    skillType: 'memory',
    combatSuitable: false,
  },
  // ---------------------------------------------------------------------------
  // Welle 2a — Class C (LLM Content)
  // ---------------------------------------------------------------------------
  'spell-duel': {
    kind: 'spell-duel',
    contentClass: 'C',
    label: 'Magier-Duell',
    description:
      'Multi-round reaction picks: opponent attacks with a spell/incantation, player picks the correct counter-spell from 4 candidates under time pressure. Length: easy=3 / medium=5 / hard=7 exchanges, reaction-window 2.5s/2.0s/1.5s.',
    whenToUse:
      'Magical duels, wizard combat, force-style stand-offs, energy battles, witch fights. The counter must thematically match the attack (counter-spell logic). Place on a hotspot DARE, NOT on a COMBAT beat — the multi-round content (3-7 exchanges) does not naturally repeat across combat-attempts.',
    genreAffinity: ['heroic-quest', 'mystery'],
    ageMin: 8,
    skillType: 'reaction',
    combatSuitable: false,
  },
  'swipe-judgement': {
    kind: 'swipe-judgement',
    contentClass: 'C',
    label: 'Swipe-Urteil',
    description:
      'Tinder-style swipe with a golden rule: each statement is shown as a card; player swipes right (= matches rule) or left (= does not). 6/8/10 statements by difficulty. Rule prompt revealed before play.',
    whenToUse:
      'Detective screening, border control, rule-based judging, sorting suspects, alibi verification under pressure.',
    genreAffinity: ['mystery', 'comedy'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'sequence-puzzle': {
    kind: 'sequence-puzzle',
    contentClass: 'C',
    label: 'Reihenfolge-Rätsel',
    description:
      'Drag-sort: player arranges 4/5/6 events or actions in the correct logical or chronological order. Engine shuffles for display; build-LLM provides canonical sequence.',
    whenToUse:
      'Planning a heist, retracing steps, recipe order, ritual setup, Rube-Goldberg-style chain reactions.',
    genreAffinity: ['heroic-quest', 'comedy', 'mystery', 'treasure-hunt'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'liar-detector': {
    kind: 'liar-detector',
    contentClass: 'C',
    label: 'Lügenfinder',
    description:
      '4 NPCs make statements about a situation. Exactly one is the liar (subtle contradictions). Player reads all four, then taps the liar. Build-LLM constructs the scenario.',
    whenToUse:
      'Multi-suspect interrogation, social deduction, identifying among-us-style traitors, finding the liar at a dinner party.',
    genreAffinity: ['mystery', 'comedy'],
    ageMin: 9,
    skillType: 'logic',
    combatSuitable: false,
  },
  'reigns-decision': {
    kind: 'reigns-decision',
    contentClass: 'C',
    label: 'Königliche Entscheidungen',
    description:
      'Reigns-style swipe decisions with stakes. 3-5 NPC questions; player swipes left/right to choose between two options. One side is the "good" choice. Length: easy=3 / medium=4 / hard=5.',
    whenToUse:
      'Diplomatic moments, moral dilemmas, ruling judgments, faction-leader-choices, captain-of-the-ship-decisions.',
    genreAffinity: ['heroic-quest', 'comedy', 'mystery'],
    ageMin: 8,
    skillType: 'wit',
    combatSuitable: false,
  },
  'mind-meld': {
    kind: 'mind-meld',
    contentClass: 'C',
    label: 'Gedankenleser',
    description:
      'NPC thinks of a target; 3 progressive hints are revealed sequentially (vague → specific). Player can guess after any hint; earlier correct = more points. Picks from 4 candidates.',
    whenToUse:
      'Mind-reading, telepathy, guessing-game with NPC, riddle progression where each clue adds detail.',
    genreAffinity: ['mystery', 'comedy', 'heroic-quest'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'code-wheel': {
    kind: 'code-wheel',
    contentClass: 'C',
    label: 'Code-Rad',
    description:
      '3 rotating rings with symbols. Player rotates each ring to the correct position. Build-LLM provides a cryptic hint lyric ("Wenn die Sonne dem Berg weicht …") that encodes the answer.',
    whenToUse:
      'Ancient mechanism, Indy-style stone disk, cryptex, multi-ring lock, Atlantis tech.',
    genreAffinity: ['treasure-hunt', 'mystery'],
    ageMin: 8,
    skillType: 'logic',
    combatSuitable: false,
  },
  'stress-meter': {
    kind: 'stress-meter',
    contentClass: 'C',
    label: 'Stress-Meter',
    description:
      'NPC monologue scrolls sentence by sentence; a stress-meter visualization fluctuates. Player taps "JETZT!" when stress peaks (= lie detected). easy=2 / medium=3 / hard=4 peaks to catch.',
    whenToUse:
      'Interrogation under pressure, LA-Noire-style truth detection, finding lies in long testimony, court-room scenes.',
    genreAffinity: ['mystery'],
    ageMin: 9,
    skillType: 'reaction',
    combatSuitable: false,
  },
  'contradiction-spotter': {
    kind: 'contradiction-spotter',
    contentClass: 'C',
    label: 'Widerspruch',
    description:
      'NPC makes a claim; player drags the contradicting KnowledgeFact (from their notes) onto the NPC. Build-LLM provides 1 correct contradicting fact id + 2-3 distractor fact ids.',
    whenToUse:
      'Phoenix-Wright-style "Press" / "Contradiction!" moments, presenting evidence, courtroom confrontation.',
    genreAffinity: ['mystery'],
    ageMin: 9,
    skillType: 'logic',
    combatSuitable: false,
  },
};

// ============================================================================
// Filter — produces the LLM-facing pool for a specific adventure context
// ============================================================================

export interface PoolFilterContext {
  /** Adventure's primary genre, used for affinity-matching. */
  genre: AdventureGenre;
  /** Optional secondary themes (e.g. 'horror', 'stealth', 'pirate') for finer matching. */
  themes?: ReadonlyArray<string>;
  /** Player's target age — games with ageMin > this are excluded. */
  targetAge: number;
  /** If true, only games with combatSuitable=true are returned (for build-beats COMBAT). */
  combatOnly?: boolean;
  /**
   * Bypass the `ENABLED_GAMES` whitelist. Default false — production callers
   * (LLM prompt builders, skeleton validator) MUST leave this off so disabled
   * games are never picked. Admin/sandbox/test callers can opt in.
   */
  includeDisabled?: boolean;
}

/**
 * Filter the global registry down to games available for this adventure.
 *
 * Filter rules (in order):
 *   1. NOT in ENABLED_GAMES whitelist AND !includeDisabled → exclude
 *   2. ageMin > targetAge → exclude
 *   3. combatOnly = true AND !combatSuitable → exclude
 *   4. genreAffinity has 'universal' → include (genre-agnostic games)
 *   5. genreAffinity matches genre OR any theme → include
 *   6. Otherwise → exclude
 *
 * Returns games in registry order for stable LLM prompts (deterministic).
 */
export function getAvailablePool(ctx: PoolFilterContext): MiniGameMetadata[] {
  const themes = ctx.themes ?? [];
  return Object.values(MINIGAME_REGISTRY).filter((game) => {
    if (!ctx.includeDisabled && !ENABLED_GAMES.has(game.kind)) return false;
    if (game.ageMin > ctx.targetAge) return false;
    if (ctx.combatOnly && !game.combatSuitable) return false;

    if (game.genreAffinity.includes('universal')) return true;

    // Genre match
    if (game.genreAffinity.includes(ctx.genre)) return true;

    // Theme match (case-insensitive substring against affinity tags)
    const themesLower = themes.map((t) => t.toLowerCase());
    for (const affinity of game.genreAffinity) {
      const affinityLower = affinity.toLowerCase();
      if (themesLower.some((t) => t === affinityLower || t.includes(affinityLower) || affinityLower.includes(t))) {
        return true;
      }
    }

    return false;
  });
}

/**
 * Lookup helper for skeletonPostProcessor + runtime validation.
 * Returns metadata for a kind, or null if the kind is unknown.
 */
export function getMiniGameMetadata(kind: MiniGameKind): MiniGameMetadata | null {
  return MINIGAME_REGISTRY[kind] ?? null;
}

/**
 * Returns true if the given kind is available for the adventure context.
 * Used by skeletonPostProcessor to validate the LLM picked from the
 * pre-filtered pool, not an arbitrary game.
 */
export function isMiniGameAvailable(kind: MiniGameKind, ctx: PoolFilterContext): boolean {
  return getAvailablePool(ctx).some((g) => g.kind === kind);
}

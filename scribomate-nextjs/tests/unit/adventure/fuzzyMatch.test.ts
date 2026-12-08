/**
 * fuzzyMatch — manifest-reconciliation token-similarity heuristic.
 *
 * Drives `reconcileToManifest` in `skeletonPostProcessor`: when a
 * beats-manifest declares an entity-ID (e.g. an NPC `mia`) and the
 * build-cast pass produced no matching ID, this helper picks the most
 * similar produced ID and renames it to the manifest ID. The historical
 * threshold accepts Levenshtein ≤ 2 on tokens of any length, which
 * silently equates 3-character tokens with completely unrelated words
 * (e.g. `mia` ↔ `die` — m→d, a→e). This file pins the desired short-
 * token behaviour against false-positive renames while keeping
 * legitimate fuzzy-matches (umlaut-loss, substring drift) intact.
 *
 * Real-world failure this guards (side-quest adventure
 * "Stille-Stadt" / hook_002):
 *   - buildbeats wrote `mia` (book-protagonist, NOT in the side-quest's
 *     mainCharacterEntityIds) into manifest.npcs.
 *   - buildcast produced 6 NPCs, none named `mia`, including the
 *     `die_hecken_herzogin` garden-warden.
 *   - reconcileToManifest called fuzzyMatch('mia', [..., 'die_hecken_herzogin'])
 *     which returned 'die_hecken_herzogin' because `levenshtein('mia', 'die')
 *     === 2 ≤ 2` triggered the token-overlap branch.
 *   - The garden-warden silently lost her identity and became NPC `mia`
 *     with display-name "Die Hecken-Herzogin". Players were confused
 *     because the actual book-protagonist Mia never appeared anywhere
 *     clickable.
 */

import { describe, it, expect } from 'vitest';
import { fuzzyMatch } from '@/lib/services/adventure/skeletonPostProcessor';

describe('fuzzyMatch — short-token false positives (REGRESSION GUARDS)', () => {
  it('mia does NOT match die_hecken_herzogin (lev("mia","die")=2 is not a real match)', () => {
    const candidates = [
      'das_haus_mit_dem_knick',
      'fenster_fips',
      'schatten_architekt',
      'die_hecken_herzogin',
    ];
    expect(fuzzyMatch('mia', candidates)).toBeNull();
  });

  it('mia does NOT match das_haus_mit_dem_knick alone (lev("mia","das")=2)', () => {
    expect(fuzzyMatch('mia', ['das_haus_mit_dem_knick'])).toBeNull();
  });

  it('tom does NOT match der_baum (lev("tom","der")=3 — at the edge but still wrong)', () => {
    // lev('tom','der') = 3, may still match via stage-3 levenshtein.
    // Acceptable fail mode: returns 'der_baum' (current bug) OR null (post-fix).
    // This case is borderline; the strict assertion below is the primary signal.
    const result = fuzzyMatch('tom', ['der_baum']);
    expect(result).toBeNull();
  });

  it('orc does NOT match elf_jaeger (3-char target, no real overlap)', () => {
    expect(fuzzyMatch('orc', ['elf_jaeger', 'troll_hueter'])).toBeNull();
  });
});

describe('fuzzyMatch — legitimate matches still work (DO NOT BREAK)', () => {
  it('exact-match always wins', () => {
    expect(fuzzyMatch('mia', ['mia', 'foo', 'bar'])).toBe('mia');
  });

  it('substring match: declared "npc_holm" matches produced "kapitaen_holm"', () => {
    expect(fuzzyMatch('npc_holm', ['kapitaen_holm', 'andere_npc'])).toBe('kapitaen_holm');
  });

  it('substring match: declared "loc_sternwarte_nordkliff" matches produced "loc_sternwarte_inneres"', () => {
    // Both share substring 'loc_sternwarte' — Stage-1 substring should match.
    // levenshtein resolves the tie if needed.
    const result = fuzzyMatch('loc_sternwarte_nordkliff', [
      'loc_sternwarte_inneres',
      'loc_andere',
    ]);
    expect(result).toBe('loc_sternwarte_inneres');
  });

  it('umlaut-omission: wachter (7 chars) matches waechter (8 chars)', () => {
    // lev('wachter', 'waechter') === 1 (insert 'e').
    // Token length ≥ 4 → should still accept lev ≤ 1.
    expect(fuzzyMatch('wachter', ['waechter', 'koenig', 'soldat'])).toBe('waechter');
  });

  it('token-overlap on long tokens: hecken_riese ↔ riesige_hecke (overlap on "hecken/hecke")', () => {
    // lev('hecken', 'hecke') === 1, token length ≥ 5 → accept.
    const result = fuzzyMatch('hecken_riese', ['riesige_hecke', 'kleiner_riese']);
    // EITHER is plausible: hecken matches hecke (lev=1) OR riese matches riesige (substring).
    // Just assert SOMETHING was matched (not null) — exact pick is config-dependent.
    expect(result).not.toBeNull();
  });
});

describe('fuzzyMatch — edge cases', () => {
  it('empty candidate list returns null', () => {
    expect(fuzzyMatch('mia', [])).toBeNull();
  });

  it('returns null when nothing is remotely similar (lev > 3 everywhere)', () => {
    expect(fuzzyMatch('voldemort', ['gandalf', 'frodo'])).toBeNull();
  });
});

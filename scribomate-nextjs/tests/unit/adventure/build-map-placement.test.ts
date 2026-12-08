/**
 * Build-Map placement-completeness — pure schema-level checks against
 * `buildMapOutputSchema` + the orchestrator's assembly logic.
 *
 * The `npcPlacements: Record<npcId, locationId>` contract is the structural
 * fix for the orphan-npc bug class. These tests pin the assembly behaviour
 * relied on by AdventureBuildPipelineOrchestrator.assembleWorldResult.
 */
import { describe, it, expect } from 'vitest';
import {
  buildMapOutputSchema,
  type BuildCastOutput,
  type BuildMapOutput,
} from '@/lib/api/schemas/adventure.schemas';

// We can't import the orchestrator helper directly (server-only deps), so
// we test the *contract* the assembly relies on: every NPC must end up in
// exactly one Location.npcIds OR be detectable as orphan.

describe('buildMapOutputSchema — npcPlacements Record contract', () => {
  it('accepts a complete placements record (every cast NPC mapped)', () => {
    // Parse from raw input — Zod will fill defaults / transform optionals.
    const input = {
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A', en: 'A' },
          description: { de: '', en: '' },
          connectionIds: [],
          biome: 'plains',
        },
      ],
      startLocationId: 'loc_a',
      npcPlacements: {
        npc_x: 'loc_a',
        npc_y: 'loc_a',
      },
    };
    const result = buildMapOutputSchema.safeParse(input);
    expect(result.success).toBe(true);
  });

  it('schema does NOT enforce key-completeness vs cast — orchestrator must check', () => {
    // The schema is intentionally permissive about which keys appear; the
    // ORCHESTRATOR cross-references npcPlacements against the cast.
    const input = {
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A', en: 'A' },
          description: { de: '', en: '' },
          connectionIds: [],
          biome: 'plains',
        },
      ],
      startLocationId: 'loc_a',
      npcPlacements: {}, // empty — schema accepts
    };
    expect(buildMapOutputSchema.safeParse(input).success).toBe(true);
  });

  it('placements pointing at unknown location IDs survive the schema (assembly drops them)', () => {
    const input = {
      locations: [
        {
          id: 'loc_a',
          name: { de: 'A', en: 'A' },
          description: { de: '', en: '' },
          connectionIds: [],
          biome: 'plains',
        },
      ],
      startLocationId: 'loc_a',
      npcPlacements: {
        npc_x: 'loc_does_not_exist',
      },
    };
    expect(buildMapOutputSchema.safeParse(input).success).toBe(true);
  });
});

// ============================================================================
// Assembly correctness — mirrors AdventureBuildPipelineOrchestrator's helper
// ============================================================================

// Re-implementation kept in test for isolation; if behaviour drifts, this
// test will diverge from production assembly and we'll catch it via the
// live integration test.
function assembleWorldResult(cast: BuildCastOutput, map: BuildMapOutput) {
  const knownLocationIds = new Set(map.locations.map((l) => l.id));
  const placementsByLocation = new Map<string, string[]>();
  for (const [npcId, locationId] of Object.entries(map.npcPlacements)) {
    if (!knownLocationIds.has(locationId)) continue;
    const bucket = placementsByLocation.get(locationId) ?? [];
    bucket.push(npcId);
    placementsByLocation.set(locationId, bucket);
  }
  const locations = map.locations.map((loc) => ({
    ...loc,
    npcIds: placementsByLocation.get(loc.id) ?? [],
  }));
  return {
    npcs: cast.npcs,
    locations,
    startLocationId: map.startLocationId,
  };
}

function npc(id: string): BuildCastOutput['npcs'][number] {
  return {
    id,
    name: { de: id, en: id },
    role: { de: '', en: '' },
    bookEntityId: undefined,
    dialogueHints: { de: '', en: '' },
    initialStatus: 'neutral',
  };
}

function locationStub(id: string): BuildMapOutput['locations'][number] {
  return {
    id,
    name: { de: id, en: id },
    description: { de: '', en: '' },
    connectionIds: [],
    interactableIds: [],
    biome: 'plains',
    requiredBeatId: undefined,
  };
}

describe('assembleWorldResult — Cast + Map merge', () => {
  it('places every NPC with a valid placement entry into the matching Location.npcIds', () => {
    const cast: BuildCastOutput = { npcs: [npc('npc_a'), npc('npc_b'), npc('npc_c')] };
    const map: BuildMapOutput = {
      locations: [locationStub('loc_x'), locationStub('loc_y')],
      startLocationId: 'loc_x',
      npcPlacements: {
        npc_a: 'loc_x',
        npc_b: 'loc_y',
        npc_c: 'loc_x',
      },
    };

    const world = assembleWorldResult(cast, map);

    const locX = world.locations.find((l) => l.id === 'loc_x')!;
    const locY = world.locations.find((l) => l.id === 'loc_y')!;
    expect(locX.npcIds.sort()).toEqual(['npc_a', 'npc_c']);
    expect(locY.npcIds).toEqual(['npc_b']);
    expect(world.npcs.map((n) => n.id).sort()).toEqual(['npc_a', 'npc_b', 'npc_c']);
  });

  it('NPC missing from placements → no location lists them → validator picks up orphan-npc', () => {
    const cast: BuildCastOutput = { npcs: [npc('npc_a'), npc('npc_missing')] };
    const map: BuildMapOutput = {
      locations: [locationStub('loc_x')],
      startLocationId: 'loc_x',
      npcPlacements: { npc_a: 'loc_x' }, // npc_missing not in placements
    };

    const world = assembleWorldResult(cast, map);

    // Cast survives — every NPC declared makes it into npcs[]
    expect(world.npcs.map((n) => n.id).sort()).toEqual(['npc_a', 'npc_missing']);
    // But location only has npc_a — npc_missing nowhere → downstream validator
    // emits orphan-npc deadlock routed to 'map' phase.
    expect(world.locations[0].npcIds).toEqual(['npc_a']);
  });

  it('placement targeting unknown location → silently dropped, NPC ends up orphaned', () => {
    const cast: BuildCastOutput = { npcs: [npc('npc_a')] };
    const map: BuildMapOutput = {
      locations: [locationStub('loc_x')],
      startLocationId: 'loc_x',
      npcPlacements: { npc_a: 'loc_ghost' }, // ghost location
    };

    const world = assembleWorldResult(cast, map);
    expect(world.locations[0].npcIds).toEqual([]);
    expect(world.npcs).toHaveLength(1);
  });

  it('empty placements + locations → all NPCs become orphans, no crash', () => {
    const cast: BuildCastOutput = { npcs: [npc('npc_a'), npc('npc_b')] };
    const map: BuildMapOutput = {
      locations: [locationStub('loc_x')],
      startLocationId: 'loc_x',
      npcPlacements: {},
    };

    const world = assembleWorldResult(cast, map);
    expect(world.locations[0].npcIds).toEqual([]);
    expect(world.npcs).toHaveLength(2);
  });
});

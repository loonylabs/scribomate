/**
 * Tests for upsertCharacterEntity — the single write path for character
 * entities across all R37 flows (whiteboard, illustration-extract, story-
 * spark-enrich, book-creator-wizard, lazy-legacy-migrator).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Silence logger
vi.mock('@/lib/logging', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const mockEntityCreate = vi.fn();
const mockEntityUpdate = vi.fn();
const mockEntityLoadByType = vi.fn();
const mockPivotCreate = vi.fn();
const mockPivotIsLinked = vi.fn();

vi.mock('@/repositories/entity.repository', () => ({
  EntityRepository: class MockEntityRepository {
    create = mockEntityCreate;
    update = mockEntityUpdate;
    loadByType = mockEntityLoadByType;
  },
}));

vi.mock('@/repositories/book-entity.repository', () => ({
  BookEntityRepository: class MockBookEntityRepository {
    create = mockPivotCreate;
    isLinked = mockPivotIsLinked;
  },
}));

import { upsertCharacterEntity } from '@/lib/services/entities/upsertCharacterEntity';
import type { Entity } from '@/types/ScribomateBookData';
import type { RepositoryClient } from '@/repositories/createRepositoryClient';

const FAKE_SUPABASE = {} as RepositoryClient;
const USER_ID = 'user-1';
const WORLD_ID = 'world-1';
const BOOK_ID = 'book-1';

function makeEntity(overrides: Partial<Entity> = {}): Entity {
  return {
    id: 'entity-1',
    worldId: WORLD_ID,
    entityType: 'character',
    name: 'Turbosahne',
    description: 'A cheeky frog',
    data: { gender: 'male', species: 'frog', traits: ['cheeky'] },
    tags: [],
    displayOrder: 0,
    isTemplate: false,
    ...overrides,
  };
}

describe('upsertCharacterEntity', () => {
  beforeEach(() => {
    mockEntityCreate.mockReset();
    mockEntityUpdate.mockReset();
    mockEntityLoadByType.mockReset();
    mockPivotCreate.mockReset();
    mockPivotIsLinked.mockReset();
  });

  describe('create path', () => {
    it('creates a new entity when no existing one matches by normalized name', async () => {
      mockEntityLoadByType.mockResolvedValue([]);
      mockEntityCreate.mockResolvedValue(makeEntity());
      mockPivotIsLinked.mockResolvedValue(false);
      mockPivotCreate.mockResolvedValue({ id: 'pivot-1' });

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        bookId: BOOK_ID,
        name: 'Turbosahne',
        description: 'A cheeky frog',
        data: { gender: 'male', species: 'frog', traits: ['cheeky'] },
        role: 'protagonist',
      });

      expect(result.created).toBe(true);
      expect(result.pivotCreated).toBe(true);
      expect(mockEntityCreate).toHaveBeenCalledWith({
        userId: USER_ID,
        worldId: WORLD_ID,
        entityType: 'character',
        name: 'Turbosahne',
        description: 'A cheeky frog',
        data: { gender: 'male', species: 'frog', traits: ['cheeky'] },
      });
      expect(mockPivotCreate).toHaveBeenCalledWith({
        bookId: BOOK_ID,
        entityId: 'entity-1',
        role: 'protagonist',
        displayOrder: 0,
      });
    });

    it('skips pivot creation when bookId is omitted', async () => {
      mockEntityLoadByType.mockResolvedValue([]);
      mockEntityCreate.mockResolvedValue(makeEntity());

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        name: 'Alice',
        data: { gender: 'female' },
      });

      expect(result.created).toBe(true);
      expect(result.pivotCreated).toBe(false);
      expect(mockPivotIsLinked).not.toHaveBeenCalled();
      expect(mockPivotCreate).not.toHaveBeenCalled();
    });
  });

  describe('update path (merge existing)', () => {
    it('shallow-merges new data onto existing when a normalized-name match is found', async () => {
      const existing = makeEntity({
        data: { gender: 'male', appearance: 'green, tall' }, // has appearance
      });
      mockEntityLoadByType.mockResolvedValue([existing]);
      mockEntityUpdate.mockResolvedValue(makeEntity({
        data: { gender: 'male', appearance: 'green, tall', species: 'frog', traits: ['loud'] },
      }));
      mockPivotIsLinked.mockResolvedValue(true);

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        bookId: BOOK_ID,
        name: 'Turbosahne',
        data: { species: 'frog', traits: ['loud'] }, // adds species + traits, keeps appearance
      });

      expect(result.created).toBe(false);
      expect(mockEntityUpdate).toHaveBeenCalledWith(
        existing.id,
        USER_ID,
        expect.objectContaining({
          data: {
            gender: 'male',
            appearance: 'green, tall',
            species: 'frog',
            traits: ['loud'],
          },
        }),
      );
      expect(mockEntityCreate).not.toHaveBeenCalled();
    });

    it('new data fields override existing values', async () => {
      const existing = makeEntity({
        data: { gender: 'unknown', traits: ['old-trait'] },
      });
      mockEntityLoadByType.mockResolvedValue([existing]);
      mockEntityUpdate.mockResolvedValue(makeEntity());

      await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        name: 'Turbosahne',
        data: { gender: 'male', traits: ['new-trait'] },
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith(
        existing.id,
        USER_ID,
        expect.objectContaining({
          data: { gender: 'male', traits: ['new-trait'] },
        }),
      );
    });

    it('keeps existing description when none provided in input', async () => {
      const existing = makeEntity({ description: 'Canonical description' });
      mockEntityLoadByType.mockResolvedValue([existing]);
      mockEntityUpdate.mockResolvedValue(existing);

      await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        name: 'Turbosahne',
        data: { species: 'frog' },
        // no description
      });

      expect(mockEntityUpdate).toHaveBeenCalledWith(
        existing.id,
        USER_ID,
        expect.objectContaining({ description: 'Canonical description' }),
      );
    });
  });

  describe('name normalization', () => {
    it.each([
      ['Turbosahne', 'TURBOSAHNE'],
      ['Turbosahne', '  turbosahne  '],
      ['Turbosahne', 'Turbo-sahne'],
      ['Turbosahne', 'Turbo Sahne'],
    ])('matches %s against %s', async (existingName, inputName) => {
      const existing = makeEntity({ name: existingName });
      mockEntityLoadByType.mockResolvedValue([existing]);
      mockEntityUpdate.mockResolvedValue(existing);

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        name: inputName,
        data: { gender: 'male' },
      });

      expect(result.created).toBe(false);
      expect(mockEntityCreate).not.toHaveBeenCalled();
    });

    it('does not match unrelated names', async () => {
      mockEntityLoadByType.mockResolvedValue([makeEntity({ name: 'Turbosahne' })]);
      mockEntityCreate.mockResolvedValue(makeEntity({ id: 'entity-2', name: 'Alice' }));

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        name: 'Alice',
        data: {},
      });

      expect(result.created).toBe(true);
      expect(mockEntityCreate).toHaveBeenCalled();
    });
  });

  describe('pivot idempotency', () => {
    it('does not create a pivot when one already exists', async () => {
      mockEntityLoadByType.mockResolvedValue([makeEntity()]);
      mockEntityUpdate.mockResolvedValue(makeEntity());
      mockPivotIsLinked.mockResolvedValue(true);

      const result = await upsertCharacterEntity({
        supabase: FAKE_SUPABASE,
        userId: USER_ID,
        worldId: WORLD_ID,
        bookId: BOOK_ID,
        name: 'Turbosahne',
        data: {},
      });

      expect(result.pivotCreated).toBe(false);
      expect(mockPivotCreate).not.toHaveBeenCalled();
    });
  });
});

/**
 * Live-LLM Integration Test — Whiteboard rename-entity
 *
 * Covers the multi-step rename pipeline:
 *   1. preLoad: book + sections (orchestrator's executeLLMCall)
 *   2. validate oldName
 *   3. build prose bundle from concept + section drafts
 *   4. LLM call: renameEntityUseCase rewrites prose with the new name
 *   5. domainPersistence:
 *        - apply LLM rewrites + deterministic name swap to the concept
 *        - rename_whiteboard_entity RPC (atomic UPDATE on cnt_books +
 *          cnt_book_sections)
 *        - R37 dual-write: cnt_entities sync for character renames
 *
 * Three test cases (one fresh book per test for isolation):
 *   - bookTitle  → simplest path, no entity sync
 *   - setting    → setting.name swap + setting.description rewrite
 *   - mainCharacter → triggers R37 sync (creates world + entity, updates
 *                     entity name, NEVER writes character name back to
 *                     concept after phase E)
 *
 * Cost per run: ~$0.003 (3 × short LLM rewrites @ flash-lite).
 */

import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';

import {
  TEST_MODEL,
  adminClient,
  fetchBalance,
} from '../_shared/initiate-route-helper';
import { setupLiveLLMSuite, ctx, shouldRun } from '../_shared/test-fixture';
import { waitForLLMJobCompletion } from '@/../tests/helpers/jobWait';

setupLiveLLMSuite('rename-entity');

interface FixtureBook {
  bookId: string;
  sectionId: string;
}

async function createWhiteboardBook(opts: {
  title: string;
  mainCharacterName: string;
  settingName: string;
}): Promise<FixtureBook> {
  const supabase = adminClient();
  const concept = {
    title: opts.title,
    premise:
      `Eine kurze Geschichte, in der ${opts.mainCharacterName} im ${opts.settingName} ein Geheimnis entdeckt.`,
    mainCharacter: {
      name: opts.mainCharacterName,
      description: `${opts.mainCharacterName} ist ein neugieriges, mutiges Kind mit großer Fantasie.`,
      appearance: `${opts.mainCharacterName} hat dunkle Locken und trägt einen roten Mantel.`,
    },
    supportingCharacters: [],
    setting: {
      name: opts.settingName,
      description: `Der ${opts.settingName} ist alt, geheimnisvoll und voller Magie.`,
    },
    sections: [
      {
        title: 'Kapitel 1',
        outline: `${opts.mainCharacterName} betritt den ${opts.settingName} und sieht eine seltsame Spur.`,
      },
    ],
  };

  const { data: book, error } = await supabase
    .from('cnt_books')
    .insert({
      user_id: ctx.testUserId,
      title: opts.title,
      book_data: {
        book: {
          bookType: 'childrens_book',
          language: 'de',
          whiteboardStoryConfig: { concept },
        },
      },
    })
    .select('id')
    .single();
  if (error || !book) throw new Error(`createWhiteboardBook failed: ${error?.message}`);
  const bookId = book.id as string;

  const { data: section, error: sErr } = await supabase
    .from('cnt_book_sections')
    .insert({
      book_id: bookId,
      section_order: 0,
      name: 'Kapitel 1',
      description: `${opts.mainCharacterName} betritt den ${opts.settingName} und sieht eine seltsame Spur am Boden.`,
      selected_draft: {
        content:
          `${opts.mainCharacterName} stand am Rand des ${opts.settingName}s und atmete tief ein. ` +
          `"Hier muss es sein", flüsterte ${opts.mainCharacterName} und blickte auf die seltsame Spur. ` +
          `Der ${opts.settingName} schien zu raunen, als würde er ${opts.mainCharacterName} willkommen heißen.`,
      },
    })
    .select('id')
    .single();
  if (sErr || !section) throw new Error(`createWhiteboardBook section failed: ${sErr?.message}`);
  return { bookId, sectionId: section.id as string };
}

async function deleteFixture(bookId: string): Promise<void> {
  const supabase = adminClient();
  // Order matters: dependents first.
  await supabase.from('cnt_book_entities').delete().eq('book_id', bookId);
  await supabase.from('cnt_book_sections').delete().eq('book_id', bookId);
  // R37 may have created a world + character entity for this book.
  const { data: bookRow } = await supabase
    .from('cnt_books')
    .select('world_id')
    .eq('id', bookId)
    .single();
  const worldId = (bookRow as { world_id?: string } | null)?.world_id;
  await supabase.from('cnt_books').delete().eq('id', bookId);
  if (worldId) {
    await supabase.from('cnt_entities').delete().eq('world_id', worldId);
    await supabase.from('cnt_worlds').delete().eq('id', worldId);
  }
}

async function postRename(body: Record<string, unknown>) {
  const { POST } = await import('@/app/api/whiteboard/rename-entity/initiate/route');
  return POST(
    new NextRequest('http://localhost/api/whiteboard/rename-entity/initiate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

describe('rename-entity /initiate (live)', () => {
  it('bookTitle — title swap + concept.title rewrite + RPC commit', async () => {
    if (!shouldRun('rename-entity bookTitle')) return;

    const oldTitle = 'Das alte Geheimnis';
    const newTitle = 'Das neue Geheimnis';
    const fx = await createWhiteboardBook({
      title: oldTitle,
      mainCharacterName: 'Wanda',
      settingName: 'Wald',
    });
    const balanceBefore = await fetchBalance(ctx.testUserId);
    const supabase = adminClient();

    try {
      const res = await postRename({
        bookId: fx.bookId,
        entityType: 'bookTitle',
        oldName: oldTitle,
        newName: newTitle,
      });
      expect(res.status).toBe(200);
      const init = (await res.json()) as { jobId: string; estimatedCredits: number };

      const jobRow = await waitForLLMJobCompletion(init.jobId, { timeoutMs: 60_000 });
      expect(jobRow.status, jobRow.error_message ?? '').toBe('completed');
      const actual = jobRow.credits_actual ?? 0;
      expect(actual).toBeGreaterThan(0);

      // Verify cnt_books.title swapped + concept.title rewritten via LLM
      const { data: bookAfter } = await supabase
        .from('cnt_books')
        .select('title, book_data')
        .eq('id', fx.bookId)
        .single();
      expect(bookAfter?.title).toBe(newTitle);
      const conceptTitle = (
        (bookAfter?.book_data as Record<string, unknown> | null)?.book as
          | { whiteboardStoryConfig?: { concept?: { title?: string } } }
          | undefined
      )?.whiteboardStoryConfig?.concept?.title;
      expect(conceptTitle).toBe(newTitle);

      // Balance dropped by ~actual; reservation released
      const balanceAfter = await fetchBalance(ctx.testUserId);
      expect(balanceAfter.reserved_credits).toBe(0);
      const delta = balanceBefore.credits - balanceAfter.credits;
      expect(Math.abs(delta - actual)).toBeLessThanOrEqual(1);

      console.log(`[rename/bookTitle] reserved=${init.estimatedCredits}, actual=${actual}, delta=${delta}`);
    } finally {
      await deleteFixture(fx.bookId);
    }
  }, 120_000);

  it('setting — name swap + setting.description rewritten by LLM', async () => {
    if (!shouldRun('rename-entity setting')) return;

    const oldSetting = 'Wald';
    const newSetting = 'Höhle';
    const fx = await createWhiteboardBook({
      title: 'Geschichte mit Setting',
      mainCharacterName: 'Wanda',
      settingName: oldSetting,
    });
    const supabase = adminClient();

    try {
      const res = await postRename({
        bookId: fx.bookId,
        entityType: 'setting',
        oldName: oldSetting,
        newName: newSetting,
      });
      expect(res.status).toBe(200);
      const init = (await res.json()) as { jobId: string };

      const jobRow = await waitForLLMJobCompletion(init.jobId, { timeoutMs: 60_000 });
      expect(jobRow.status, jobRow.error_message ?? '').toBe('completed');

      // setting.name was swapped deterministically
      const { data: bookAfter } = await supabase
        .from('cnt_books')
        .select('book_data')
        .eq('id', fx.bookId)
        .single();
      const concept = (
        (bookAfter?.book_data as Record<string, unknown> | null)?.book as
          | { whiteboardStoryConfig?: { concept?: { setting?: { name?: string; description?: string } } } }
          | undefined
      )?.whiteboardStoryConfig?.concept;
      expect(concept?.setting?.name).toBe(newSetting);

      // setting.description should reference the new name (LLM rewrite).
      // We don't pin the exact text — just assert the new word appears
      // OR the old word is gone, since the LLM may rewrite freely.
      const desc = concept?.setting?.description ?? '';
      expect(desc.includes(oldSetting)).toBe(false);
      expect(desc.toLowerCase()).toContain(newSetting.toLowerCase());

      console.log(`[rename/setting] new description="${desc.slice(0, 80)}..."`);
    } finally {
      await deleteFixture(fx.bookId);
    }
  }, 120_000);

  it('mainCharacter — entity name updated via R37 sync (NOT in concept)', async () => {
    if (!shouldRun('rename-entity mainCharacter')) return;

    const oldName = 'Wanda';
    const newName = 'Mira';
    const fx = await createWhiteboardBook({
      title: 'Geschichte mit Charakter',
      mainCharacterName: oldName,
      settingName: 'Wald',
    });
    const supabase = adminClient();

    try {
      const res = await postRename({
        bookId: fx.bookId,
        entityType: 'mainCharacter',
        oldName,
        newName,
      });
      expect(res.status).toBe(200);
      const init = (await res.json()) as { jobId: string };

      const jobRow = await waitForLLMJobCompletion(init.jobId, { timeoutMs: 60_000 });
      expect(jobRow.status, jobRow.error_message ?? '').toBe('completed');

      // R37: book has a world_id, world has a character entity with the new name.
      const { data: bookAfter } = await supabase
        .from('cnt_books')
        .select('world_id, book_data')
        .eq('id', fx.bookId)
        .single();
      const worldId = (bookAfter as { world_id?: string } | null)?.world_id;
      expect(worldId, 'R37 must auto-create a world for the book').toBeTruthy();

      const { data: entities } = await supabase
        .from('cnt_entities')
        .select('id, name, entity_type')
        .eq('world_id', worldId!)
        .eq('entity_type', 'character');
      const characterEntity = (entities ?? []).find(
        (e) => (e as { name: string }).name === newName,
      );
      expect(
        characterEntity,
        `entity should be renamed to "${newName}" via EntityRepository.update`,
      ).toBeTruthy();

      // The section prose got rewritten by the LLM — the old name shouldn't
      // appear anywhere in the persisted section_data anymore.
      const { data: sectionAfter } = await supabase
        .from('cnt_book_sections')
        .select('selected_draft, description')
        .eq('id', fx.sectionId)
        .single();
      const draftContent = (sectionAfter?.selected_draft as { content?: string } | null)?.content ?? '';
      expect(
        draftContent.includes(oldName),
        `section draft should not still contain the old name "${oldName}"`,
      ).toBe(false);
      expect(draftContent.toLowerCase()).toContain(newName.toLowerCase());

      // Concept-side: character names are NOT written back to concept post-phase-E.
      // We don't assert anything on concept.mainCharacter.name — only the entity.

      console.log(`[rename/mainCharacter] entity renamed to "${newName}", section rewritten`);
    } finally {
      await deleteFixture(fx.bookId);
    }
  }, 120_000);
});

// tests/security/whiteboard-deletion.test.ts
// Whiteboard session deletion tests.
// Verifies session deletion via API, conversation clearing, and cross-user RLS isolation.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { api } from './helpers/api';
import { getAuthCookie, TEST_USERS, TEST_BOOKS } from './helpers/auth';
import { countLocalDB, execLocalSQL, execLocalSQLPiped, queryLocalDB } from './helpers/db';

// Deterministic UUID for the test session row
const TEST_SESSION_ROW_ID = 'e2e00000-0000-4000-d001-000000000001';
const TEST_SESSION_ID = 'e2e-wb-delete-test';

describe('Whiteboard Session Deletion', () => {
  let adminCookie: string;
  let approvedCookie: string;

  beforeAll(async () => {
    adminCookie = await getAuthCookie('admin');
    approvedCookie = await getAuthCookie('approved');
  });

  afterAll(() => {
    // Cleanup: remove test sessions if they still exist
    try {
      execLocalSQL(`DELETE FROM sess_whiteboard WHERE id = '${TEST_SESSION_ROW_ID}'`);
    } catch {
      // Already gone — fine
    }
  });

  /**
   * Helper: insert a whiteboard session for the admin user linked to the admin test book.
   * Uses execLocalSQLPiped to avoid shell escaping issues with JSONB.
   */
  function insertTestSession(sessionId: string = TEST_SESSION_ID, rowId: string = TEST_SESSION_ROW_ID) {
    const sessionData = JSON.stringify({
      sessionId,
      currentPhase: 'phase1',
      conversationHistory: [{ role: 'user', content: 'hello', timestamp: '2026-03-01T00:00:00Z' }],
      readinessScore: 0.5,
      smartOptions: [],
      isComplete: false,
      startedAt: '2026-03-01T00:00:00Z',
      lastSavedAt: '2026-03-01T00:00:00Z',
    });
    execLocalSQLPiped(
      `INSERT INTO sess_whiteboard (id, user_id, book_id, session_id, current_phase, is_complete, session_data, created_at, updated_at)
       VALUES ('${rowId}', '${TEST_USERS.admin.id}', '${TEST_BOOKS.adminBook}', '${sessionId}', 'phase1', false, '${sessionData}'::jsonb, NOW(), NOW())
       ON CONFLICT DO NOTHING;`,
    );
  }

  it('admin can delete own whiteboard session via API', async () => {
    // 1. Insert session
    insertTestSession();
    expect(countLocalDB('sess_whiteboard', `id = '${TEST_SESSION_ROW_ID}'`)).toBe(1);

    // 2. Delete via API
    const response = await api.delete(
      `/api/whiteboard/session/${TEST_SESSION_ID}`,
      adminCookie,
    );
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.deleted).toBe(true);

    // 3. Verify row is gone in DB
    expect(countLocalDB('sess_whiteboard', `id = '${TEST_SESSION_ROW_ID}'`)).toBe(0);
  });

  it('conversation clear preserves extracted prompts but clears conversation (GDPR)', async () => {
    const conversationSessionId = 'e2e-wb-conversation-clear';
    const conversationRowId = 'e2e00000-0000-4000-d001-000000000002';

    // GDPR-preserved fields (user's creative work product)
    const preservedPrompts = {
      genrePrompt: 'Epic Fantasy with dragons',
      settingPrompt: 'Medieval kingdom under siege',
      characterPrompts: ['Dragon rider protagonist'],
    };

    try {
      // 1. Insert session with conversation data AND extracted prompts
      const sessionData = JSON.stringify({
        sessionId: conversationSessionId,
        currentPhase: 'phase2',
        conversationHistory: [
          { role: 'user', content: 'I want a fantasy story', timestamp: '2026-03-01T00:00:00Z' },
          { role: 'assistant', content: 'Great choice!', timestamp: '2026-03-01T00:01:00Z' },
        ],
        readinessScore: 0.85,
        smartOptions: ['Option A', 'Option B'],
        extractedPrompts: preservedPrompts,
        entryStrategy: 'dialog',
        context: { theme: 'heroism', tone: 'epic' },
        decompositionTags: ['world-building', 'character-arc'],
        isComplete: false,
        startedAt: '2026-03-01T00:00:00Z',
        lastSavedAt: '2026-03-01T00:01:00Z',
        messagesSinceTopicSwitch: 3,
      });
      execLocalSQLPiped(
        `INSERT INTO sess_whiteboard (id, user_id, book_id, session_id, current_phase, is_complete, session_data, created_at, updated_at)
         VALUES ('${conversationRowId}', '${TEST_USERS.admin.id}', '${TEST_BOOKS.adminBook}', '${conversationSessionId}', 'phase2', false, '${sessionData}'::jsonb, NOW(), NOW());`,
      );
      expect(countLocalDB('sess_whiteboard', `id = '${conversationRowId}'`)).toBe(1);

      // 2. Clear conversation via API
      const response = await api.delete(
        `/api/whiteboard/session/${conversationSessionId}/conversation`,
        adminCookie,
      );
      expect(response.ok).toBe(true);

      const data = await response.json();
      expect(data.success).toBe(true);

      // 3. Verify session row STILL exists (not deleted)
      expect(countLocalDB('sess_whiteboard', `id = '${conversationRowId}'`)).toBe(1);

      // 4. Read full session state from DB
      const rows = queryLocalDB<{
        current_phase: string;
        is_complete: boolean;
        session_data: string;
      }>(
        `SELECT current_phase, is_complete, session_data::text FROM sess_whiteboard WHERE id = '${conversationRowId}'`,
      );
      expect(rows.length).toBe(1);

      const row = rows[0];
      const sd = typeof row.session_data === 'string'
        ? JSON.parse(row.session_data)
        : row.session_data;

      // 5. Verify CLEARED fields (conversation data gone)
      expect(row.current_phase).toBe('phase0');
      expect(row.is_complete).toBe(false);
      expect(sd.conversationHistory).toEqual([]);
      expect(sd.readinessScore).toBe(0);
      expect(sd.smartOptions).toEqual([]);
      expect(sd.messagesSinceTopicSwitch).toBe(0);

      // 6. Verify PRESERVED fields (user's creative work product)
      expect(sd.extractedPrompts).toEqual(preservedPrompts);
      expect(sd.entryStrategy).toBe('dialog');
      expect(sd.context).toEqual({ theme: 'heroism', tone: 'epic' });
      expect(sd.decompositionTags).toEqual(['world-building', 'character-arc']);
    } finally {
      execLocalSQL(`DELETE FROM sess_whiteboard WHERE id = '${conversationRowId}'`);
    }
  });

  it('approved user cannot delete admin whiteboard session (RLS)', async () => {
    // 1. Insert session owned by admin
    insertTestSession();
    expect(countLocalDB('sess_whiteboard', `id = '${TEST_SESSION_ROW_ID}'`)).toBe(1);

    try {
      // 2. Approved user tries to delete admin's session
      const response = await api.delete(
        `/api/whiteboard/session/${TEST_SESSION_ID}`,
        approvedCookie,
      );

      // The API returns 200 with deleted: false (RLS silently filters — no rows match)
      const data = await response.json();
      expect(data.deleted).toBe(false);

      // 3. Verify admin's session still exists in DB (RLS blocked deletion)
      expect(countLocalDB('sess_whiteboard', `id = '${TEST_SESSION_ROW_ID}'`)).toBe(1);
    } finally {
      // Cleanup
      execLocalSQL(`DELETE FROM sess_whiteboard WHERE id = '${TEST_SESSION_ROW_ID}'`);
    }
  });
});

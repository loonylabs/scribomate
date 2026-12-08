// tests/security/account-deletion.test.ts
// GDPR Art. 17: Account deletion tests.
// Verifies full deletion flow, legal record anonymization, and re-registration.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { queryLocalDB, countLocalDB, execLocalSQL, execLocalSQLPiped } from './helpers/db';
import { createTempUser, createTestBook } from './helpers/temp-user';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('GDPR Art. 17: Account Deletion', () => {
  it('full account deletion via API removes all user data', async () => {
    const email = `deletion-${Date.now()}@scribomate.test`;
    const tempUser = await createTempUser(email);
    const userId = tempUser.id;

    try {
      // Create a book with content
      const bookId = await createTestBook(tempUser.cookie, 'Book To Delete');
      expect(bookId).toBeTruthy();

      // Insert a section for cascade verification
      execLocalSQL(
        `INSERT INTO cnt_book_sections (id, book_id, name, section_order, status, created_at, updated_at) VALUES (gen_random_uuid(), '${bookId}', 'Test Section', 1, 'finalized', NOW(), NOW())`,
      );

      // Insert a whiteboard session for cascade verification
      execLocalSQLPiped(
        `INSERT INTO sess_whiteboard (id, user_id, book_id, session_id, current_phase, is_complete, created_at, updated_at) VALUES (gen_random_uuid(), '${userId}', '${bookId}', 'gdpr-deletion-test', 'phase1', false, NOW(), NOW());`,
      );

      // Verify data exists before deletion
      expect(countLocalDB('user_profiles', `id = '${userId}'`)).toBe(1);
      expect(countLocalDB('cnt_books', `user_id = '${userId}'`)).toBeGreaterThanOrEqual(1);
      expect(countLocalDB('cnt_book_sections', `book_id = '${bookId}'`)).toBeGreaterThanOrEqual(1);
      expect(countLocalDB('bill_quota_balances', `user_id = '${userId}'`)).toBeGreaterThanOrEqual(1);
      expect(countLocalDB('sess_whiteboard', `user_id = '${userId}'`)).toBeGreaterThanOrEqual(1);

      // Delete account via API
      const response = await api.put('/api/users/account/delete', {}, tempUser.cookie);
      expect(response.status).toBe(200);

      // Wait for async deletion to complete
      await delay(2000);

      // DB verification: user data is GONE
      expect(countLocalDB('user_profiles', `id = '${userId}'`)).toBe(0);
      expect(countLocalDB('cnt_books', `user_id = '${userId}'`)).toBe(0);
      expect(countLocalDB('cnt_book_sections', `book_id = '${bookId}'`)).toBe(0);
      expect(countLocalDB('bill_quota_balances', `user_id = '${userId}'`)).toBe(0);
      expect(countLocalDB('sess_whiteboard', `user_id = '${userId}'`)).toBe(0);
      expect(countLocalDB('auth.users', `id = '${userId}'`)).toBe(0);
    } finally {
      tempUser.cleanup();
    }
  }, 30_000);

  it('legal records are anonymized, not deleted', async () => {
    const email = `anon-legal-${Date.now()}@scribomate.test`;
    const tempUser = await createTempUser(email);
    const userId = tempUser.id;

    try {
      // Insert a ToS acceptance record
      execLocalSQL(
        `INSERT INTO aud_tos_acceptances (user_id, email_at_acceptance, tos_version, ip_address, accepted_at) VALUES ('${userId}', '${email}', '2026-03-01', '127.0.0.1', NOW()) ON CONFLICT DO NOTHING`,
      );

      // Verify it exists with user_id set
      expect(
        countLocalDB('aud_tos_acceptances', `user_id = '${userId}'`),
      ).toBeGreaterThanOrEqual(1);

      // Delete account via API
      const response = await api.put('/api/users/account/delete', {}, tempUser.cookie);
      expect(response.status).toBe(200);

      // Wait for deletion to complete
      await delay(2000);

      // Verify: ToS record still exists but user_id is NULL (anonymized)
      const tosRecords = queryLocalDB<{
        user_id: string | null;
        email_at_acceptance: string;
      }>(
        `SELECT user_id, email_at_acceptance FROM aud_tos_acceptances WHERE email_at_acceptance = '${email}'`,
      );
      expect(tosRecords.length).toBeGreaterThanOrEqual(1);
      expect(tosRecords[0].user_id).toBeNull();
      expect(tosRecords[0].email_at_acceptance).toBe(email);
    } finally {
      tempUser.cleanup();
    }
  }, 30_000);

  it('credit bookings survive the account without a person attached', async () => {
    // § 147 AO wants booking records kept for ten years, and three documents
    // promise eight — the foreign key is ON DELETE SET NULL for exactly that
    // reason. Deleting the rows outright would make all of that untrue.
    const email = `ledger-retention-${Date.now()}@scribomate.test`;
    const tempUser = await createTempUser(email);
    const userId = tempUser.id;
    const marker = `ledger-retention-${Date.now()}`;

    try {
      execLocalSQLPiped(
        `INSERT INTO bill_credit_ledger (user_id, ledger_type, amount_change, balance_before, balance_after, reason) VALUES ('${userId}', 'purchase', 1000, 0, 1000, '${marker}');`,
      );
      expect(countLocalDB('bill_credit_ledger', `reason = '${marker}'`)).toBe(1);

      const response = await api.put('/api/users/account/delete', {}, tempUser.cookie);
      expect(response.status).toBe(200);
      await delay(2000);

      expect(countLocalDB('user_profiles', `id = '${userId}'`)).toBe(0);

      const ledger = queryLocalDB<{ user_id: string | null; amount_change: number }>(
        `SELECT user_id, amount_change FROM bill_credit_ledger WHERE reason = '${marker}'`,
      );
      expect(ledger.length).toBe(1);
      expect(ledger[0].user_id).toBeNull();
      expect(Number(ledger[0].amount_change)).toBe(1000);
    } finally {
      execLocalSQLPiped(`DELETE FROM bill_credit_ledger WHERE reason = '${marker}';`);
      tempUser.cleanup();
    }
  }, 30_000);

  it('re-registration works after account deletion', async () => {
    const email = `reregister-${Date.now()}@scribomate.test`;

    // 1. Create and delete user
    const tempUser = await createTempUser(email);
    const oldUserId = tempUser.id;

    const response = await api.put('/api/users/account/delete', {}, tempUser.cookie);
    expect(response.status).toBe(200);
    await delay(2000);

    // 2. Verify old user is gone
    expect(countLocalDB('user_profiles', `id = '${oldUserId}'`)).toBe(0);

    // 3. Re-register with same email
    const newUser = await createTempUser(email, 'NewPassword-2026!');

    try {
      // 4. Verify new user is a different identity
      expect(newUser.id).not.toBe(oldUserId);

      // 5. Verify fresh profile exists
      const newProfile = queryLocalDB<{ id: string; role: string }>(
        `SELECT id, role FROM user_profiles WHERE id = '${newUser.id}'`,
      );
      expect(newProfile.length).toBe(1);

      // 6. Verify fresh quota (no old data leakage)
      expect(
        countLocalDB('bill_quota_balances', `user_id = '${newUser.id}'`),
      ).toBeGreaterThanOrEqual(1);

      // 7. Verify no old books leaked to new account
      expect(countLocalDB('cnt_books', `user_id = '${newUser.id}'`)).toBe(0);
    } finally {
      newUser.cleanup();
    }
  }, 30_000);
});

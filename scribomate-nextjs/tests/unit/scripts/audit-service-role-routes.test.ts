/**
 * Unit tests for the audit-service-role-routes script.
 *
 * The actual script runs as a CLI (Node + tsx). We import its pure
 * analyzer function and feed it synthetic file contents to verify the
 * classification logic without touching the filesystem.
 */
import { describe, it, expect } from 'vitest';
import { analyzeFile } from '../../../scripts/audit-service-role-routes';

const FAKE_PATH = 'src/app/api/fake/route.ts';

describe('audit-service-role-routes — analyzeFile', () => {
  it('classifies as verified when requireBookAccess precedes createJobServiceClient', () => {
    const content = `
import { requireBookAccess } from '@/lib/api/book-access';
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';

export async function POST(request) {
  const { user, supabase } = await requireAuthWithClient();
  const access = await requireBookAccess(supabase, user.id, bookId);
  if (!access.ok) return access.response;

  const sc = createJobServiceClient();
  // ... safe service-role use post-ownership-check
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified).toHaveLength(1);
    expect(unverified).toHaveLength(0);
  });

  it('classifies as verified when .eq("user_id", ...) follows createJobServiceClient', () => {
    const content = `
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';

export async function POST(request) {
  const sc = createJobServiceClient();
  const { data } = await sc.from('cnt_books')
    .select('title, book_data')
    .eq('id', bookId)
    .eq('user_id', userId)
    .single();
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified).toHaveLength(1);
    expect(unverified).toHaveLength(0);
  });

  it('classifies as unverified when neither pattern is present', () => {
    const content = `
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';

export async function POST(request) {
  const sc = createJobServiceClient();
  const { data } = await sc.from('cnt_books')
    .select('book_data')
    .eq('id', bookId)
    .single();
  // IDOR: no ownership check on bookId
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified).toHaveLength(0);
    expect(unverified).toHaveLength(1);
    expect(unverified[0].snippet).toContain('createJobServiceClient');
  });

  it('returns empty arrays when there is no createJobServiceClient call', () => {
    const content = `
import { requireAuthWithClient } from '@/lib/api';

export async function POST(request) {
  const { user, supabase } = await requireAuthWithClient();
  // No service-role here.
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified).toHaveLength(0);
    expect(unverified).toHaveLength(0);
  });

  it('classifies as verified with inline session-ownership check (turn/move pattern)', () => {
    const content = `
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';

export async function POST(request) {
  const session = await getSessionById(sessionId, supabase);
  if (!session || session.user_id !== user.id) {
    return NextResponse.json({ error: 'not-found' }, { status: 404 });
  }
  const sc = createJobServiceClient();
  // Service-role used post-session-ownership-check — safe
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified).toHaveLength(1);
    expect(unverified).toHaveLength(0);
  });

  it('counts multiple call sites separately', () => {
    const content = `
import { createJobServiceClient } from '@/lib/services/jobs/serviceClient';
import { requireBookAccess } from '@/lib/api/book-access';

export async function POST(request) {
  // Site 1: unverified — no preceding helper, no following filter
  const sc1 = createJobServiceClient();
  const a = await sc1.from('cnt_books').select('book_data').eq('id', bookId).single();

  // After many lines, second call site WITH ownership helper
  const { user, supabase } = await requireAuthWithClient();
  const access = await requireBookAccess(supabase, user.id, otherId);
  if (!access.ok) return access.response;
  const sc2 = createJobServiceClient();
}
`.trim();

    const { verified, unverified } = analyzeFile(FAKE_PATH, content);
    expect(verified.length + unverified.length).toBe(2);
  });

  it('captures correct line number (1-indexed) and snippet for each call site', () => {
    const content = ['line1', 'line2', 'const sc = createJobServiceClient();', 'line4'].join('\n');

    const { unverified } = analyzeFile(FAKE_PATH, content);
    expect(unverified).toHaveLength(1);
    expect(unverified[0].line).toBe(3);
    expect(unverified[0].snippet).toBe('const sc = createJobServiceClient();');
    expect(unverified[0].path).toBe(FAKE_PATH);
  });
});

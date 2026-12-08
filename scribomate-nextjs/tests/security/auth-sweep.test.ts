// tests/security/auth-sweep.test.ts
// Comprehensive 401 sweep: one test per protected endpoint.
// Anonymous fetch (no cookie) → expect 401.
// Grouped by domain for readability.

import { describe, it, expect } from 'vitest';
import { api } from './helpers/api';
import { TEST_BOOKS } from './helpers/auth';

// ---------------------------------------------------------------------------
// Helper: dispatch anonymous request by method
// ---------------------------------------------------------------------------
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface Endpoint {
  method: Method;
  path: string;
}

function callAnonymous(ep: Endpoint): Promise<Response> {
  switch (ep.method) {
    case 'GET':
      return api.get(ep.path);
    case 'POST':
      return api.post(ep.path);
    case 'PUT':
      return api.put(ep.path, {});
    case 'PATCH':
      return api.patch(ep.path, {});
    case 'DELETE':
      return api.delete(ep.path);
  }
}

const FAKE_ID = '00000000-0000-0000-0000-000000000000';
const ADMIN_BOOK = TEST_BOOKS.adminBook;
const SEED_SECTION = 'e2e00000-0000-4000-c001-000000000001';

// ---------------------------------------------------------------------------
// Endpoint definitions, grouped by domain
// ---------------------------------------------------------------------------

const BOOKS: Endpoint[] = [
  { method: 'GET', path: '/api/books' },
  { method: 'POST', path: '/api/books' },
  { method: 'GET', path: `/api/books/${ADMIN_BOOK}` },
  { method: 'DELETE', path: `/api/books/${ADMIN_BOOK}` },
  { method: 'PUT', path: '/api/books/reorder' },
  { method: 'GET', path: `/api/books/${ADMIN_BOOK}/sections` },
];

const AI_BOOK_CREATOR: Endpoint[] = [
  { method: 'POST', path: '/api/ai/character/create' },
  { method: 'POST', path: '/api/ai/plot/create' },
  { method: 'POST', path: '/api/ai/narrative/create' },
];

const AI_SECTION_WIZARD: Endpoint[] = [
  { method: 'POST', path: '/api/ai/section-wizard/beats' },
  { method: 'POST', path: '/api/ai/section-wizard/drafts' },
];

const AI_ILLUSTRATION: Endpoint[] = [
  { method: 'POST', path: '/api/ai/illustration/extract-protagonist' },
  { method: 'POST', path: '/api/ai/illustration/generate-moment-prompt' },
];

const AI_MANUAL: Endpoint[] = [
  { method: 'POST', path: '/api/ai/cover/concept' },
  { method: 'POST', path: '/api/ai/translation/translate-section' },
];

const WHITEBOARD: Endpoint[] = [
  { method: 'POST', path: '/api/whiteboard/session' },
  { method: 'GET', path: '/api/whiteboard/session' },
  { method: 'POST', path: '/api/whiteboard/extract' },
  { method: 'POST', path: '/api/whiteboard/generate-story-concept' },
];

const STORY_SPARK: Endpoint[] = [
  { method: 'POST', path: '/api/story-spark/generate-concept' },
  { method: 'POST', path: '/api/story-spark/save-book' },
  { method: 'GET', path: '/api/story-spark/tags' },
];

const EXPORTS: Endpoint[] = [
  { method: 'POST', path: '/api/exports/initiate' },
  { method: 'POST', path: '/api/exports/epub/initiate' },
  { method: 'POST', path: '/api/exports/section-image/initiate' },
  { method: 'POST', path: '/api/exports/story-video/initiate' },
];

const SERIES: Endpoint[] = [
  { method: 'GET', path: '/api/series' },
  { method: 'POST', path: '/api/series' },
  { method: 'GET', path: `/api/series/${FAKE_ID}` },
];

const WORLDS: Endpoint[] = [
  { method: 'GET', path: '/api/worlds' },
  { method: 'POST', path: '/api/worlds' },
  { method: 'GET', path: `/api/worlds/${FAKE_ID}` },
];

const COLLECTIONS: Endpoint[] = [
  { method: 'GET', path: '/api/collections' },
  { method: 'POST', path: '/api/collections' },
  { method: 'GET', path: `/api/collections/${FAKE_ID}` },
];

const USERS: Endpoint[] = [
  { method: 'GET', path: '/api/users/quota' },
  { method: 'GET', path: '/api/users/usage' },
  { method: 'GET', path: '/api/users/role' },
];

const AGENT: Endpoint[] = [
  { method: 'POST', path: '/api/agent/create-book' },
  { method: 'POST', path: '/api/agent/book-pipeline' },
];

const PURCHASES: Endpoint[] = [
  { method: 'POST', path: '/api/purchases/initiate' },
  { method: 'POST', path: '/api/purchases/checkout-ls' },
];

const PREFERENCES: Endpoint[] = [
  { method: 'GET', path: '/api/preferences/model-selections' },
  { method: 'POST', path: '/api/preferences/model-selections/bulk' },
];

const VOICE_ASSIGNMENTS: Endpoint[] = [
  { method: 'GET', path: `/api/voice-assignments/book/${ADMIN_BOOK}` },
  { method: 'GET', path: `/api/voice-assignments/${SEED_SECTION}` },
];

// ---------------------------------------------------------------------------
// Test groups
// ---------------------------------------------------------------------------

const ALL_GROUPS: { label: string; endpoints: Endpoint[] }[] = [
  { label: 'Books', endpoints: BOOKS },
  { label: 'AI — Book Creator', endpoints: AI_BOOK_CREATOR },
  { label: 'AI — Section Wizard', endpoints: AI_SECTION_WIZARD },
  { label: 'AI — Illustration', endpoints: AI_ILLUSTRATION },
  { label: 'AI — Manual Auth', endpoints: AI_MANUAL },
  { label: 'Whiteboard', endpoints: WHITEBOARD },
  { label: 'Story Spark', endpoints: STORY_SPARK },
  { label: 'Exports', endpoints: EXPORTS },
  { label: 'Series', endpoints: SERIES },
  { label: 'Worlds', endpoints: WORLDS },
  { label: 'Collections', endpoints: COLLECTIONS },
  { label: 'Users', endpoints: USERS },
  { label: 'Agent', endpoints: AGENT },
  { label: 'Purchases', endpoints: PURCHASES },
  { label: 'Preferences', endpoints: PREFERENCES },
  { label: 'Voice Assignments', endpoints: VOICE_ASSIGNMENTS },
];

// ---------------------------------------------------------------------------
// Run: anonymous request → expect 401
// ---------------------------------------------------------------------------
for (const group of ALL_GROUPS) {
  describe(`Auth Sweep — ${group.label}: Anonymous → 401`, () => {
    for (const ep of group.endpoints) {
      it(`${ep.method} ${ep.path} → 401`, async () => {
        const response = await callAnonymous(ep);
        expect(response.status).toBe(401);
      });
    }
  });
}

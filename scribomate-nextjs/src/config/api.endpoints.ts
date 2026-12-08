// src/config/api.endpoints.ts
// API endpoint definitions - RELATIVE PATHS ONLY
// The base URL is handled by api.client.ts (defaults to same-origin for Next.js API Routes)

export const API_ENDPOINTS = {
  // Books
  BOOKS: '/api/books',
  BOOK_BY_ID: (id: string) => `/api/books/${id}`,
  BOOK_SECTIONS: (bookId: string) => `/api/books/${bookId}/sections`,
  BOOK_ACTIVATE: (id: string) => `/api/books/${id}/activate`,
  BOOK_SYNC: (id: string) => `/api/books/${id}/sync`,
  BOOK_ILLUSTRATION: (bookId: string) => `/api/books/${bookId}/illustration`,

  // AI - General
  AI_ASSISTANT: '/api/ai/assistant',
  AI_WHITEBOARD: '/api/ai/whiteboard',
  AI_SYNONYM: '/api/ai/text-improvement/synonym',

  // AI - BookCreator Entity Generation: removed. These named the `/create`
  // routes deleted in fea9a7b52 (R42 Phase 2.2) and resolved to 404 from that
  // day on. Entity generation goes through ENTITY_INITIATE_ENDPOINTS in
  // `src/lib/services/bookCreator.service.ts`; the book title goes through
  // `useAITitleGeneration`. Both post to the `/initiate` variants.

  // AI - Section Wizard. NOTE: these are PREFIXES, not full paths —
  // `wizardPost` in sectionCreator.service.ts appends `/initiate`.
  SECTION_WIZARD_BEATS: '/api/ai/section-wizard/beats',
  SECTION_WIZARD_DRAFTS: '/api/ai/section-wizard/drafts',
  SECTION_WIZARD_CRITIQUE: '/api/ai/section-wizard/critique',
  SECTION_WIZARD_REWRITE: '/api/ai/section-wizard/rewrite',
  SECTION_WIZARD_REWRITE_FOCUSED: '/api/ai/section-wizard/rewrite-focused',
  SECTION_WIZARD_SUMMARY: '/api/ai/section-wizard/summary',

  // AI - Compression
  AI_COMPRESSION: '/api/ai/compression/entity',

  // Whiteboard
  WHITEBOARD_ADAPTIVE_MESSAGE: '/api/whiteboard/adaptive-message',
  WHITEBOARD_EXTRACT: '/api/whiteboard/extract',
  WHITEBOARD_EXTRACT_PROMPTS: '/api/whiteboard/extract-prompts',
  WHITEBOARD_EXTRACT_DNA: '/api/whiteboard/extract-dna',
  WHITEBOARD_GENERATE_SEED: '/api/whiteboard/generate-seed',
  WHITEBOARD_GENERATE_WILD_IDEAS: '/api/whiteboard/generate-wild-ideas',
  WHITEBOARD_CONVERSATION: (bookId: string) => `/api/whiteboard/conversation/${bookId}`,

  // Preferences
  PREFERENCES_MODEL_SELECTIONS: '/api/preferences/model-selections',
  PREFERENCES_MODEL_SELECTION: (useCase: string) => `/api/preferences/model-selections/${useCase}`,
  PREFERENCES_MODEL_SELECTIONS_BULK: '/api/preferences/model-selections/bulk',

  // Models
  MODELS: '/api/models',
  MODELS_BY_PROVIDER: (provider: string) => `/api/models/${provider}`,

  // Tiers
  TIERS: '/api/tiers',
  TIER_BY_ID: (tierId: string) => `/api/tiers/${tierId}`,

  // Compliance
  COMPLIANCE_TOS_ACCEPT: '/api/compliance/tos/accept',
  COMPLIANCE_TOS_STATUS: '/api/compliance/tos/status',
  COMPLIANCE_TOS_VERSION: '/api/compliance/tos/version',

  // Purchases & Subscriptions
  PURCHASES_CHECKOUT: '/api/purchases/checkout',
  PURCHASES_INITIATE: '/api/purchases/initiate',
  PURCHASES_CONFIRM: (id: string) => `/api/purchases/${id}/confirm`,
  PURCHASES_COUPON_VALIDATE: '/api/purchases/coupon/validate',
  PURCHASES_HISTORY: '/api/purchases/history',

  // Usage
  USAGE_CREDITS_BY_BOOK: '/api/usage/credits/by-book',

  // User (handled via Supabase auth)
  USER_PROFILE: '/api/user/profile',
  USER_CREDITS: '/api/user/credits',
  USER_QUOTA: '/api/user/quota',

  // Auth (handled by Supabase client-side)
  AUTH_LOGIN: '/api/auth/login',
  AUTH_LOGOUT: '/api/auth/logout',
  AUTH_REGISTER: '/api/auth/register',

  // Health
  HEALTH: '/api/health',

  // Worlds & Entities
  WORLD_ENTITIES: (worldId: string) => `/api/worlds/${worldId}/entities`,

  // AI - Illustration (TTI)
  ILLUSTRATION_EXTRACT_PROTAGONIST: '/api/ai/illustration/extract-protagonist',
  ILLUSTRATION_TRANSLATE_PROTAGONIST: '/api/ai/illustration/translate-protagonist',
  ILLUSTRATION_EXTRACT_SECTION_MOMENTS: '/api/ai/illustration/extract-section-moments',
  ILLUSTRATION_DISCOVER_SECTION_MOMENT: '/api/ai/illustration/discover-section-moment',
  ILLUSTRATION_REASSIGN_MOMENT_LOCATION: '/api/ai/illustration/reassign-moment-location',
  /**
   * Character extraction is a two-phase pipeline (Visual → Persona-Pass-2).
   * The legacy single-call `/extract-characters/initiate` route is gone;
   * `runCharacterExtractionPipeline` POSTs directly to this endpoint.
   */
  ILLUSTRATION_EXTRACT_CHARACTERS_PIPELINE:
    '/api/ai/illustration/extract-characters/pipeline/initiate',

  // TTI (Text-to-Image)
  TTI_REFRESH_URLS: '/api/tti/refresh-urls',

  // Collections (Plot Management)
  COLLECTIONS: '/api/collections',
  COLLECTION_BY_ID: (collectionId: string) => `/api/collections/${collectionId}`,
  COLLECTION_ITEMS: (collectionId: string) => `/api/collections/${collectionId}/items`,
  COLLECTION_ITEM: (collectionId: string, bookId: string) => `/api/collections/${collectionId}/items/${bookId}`,
  COLLECTION_MEMBERSHIPS: '/api/collections/memberships',
} as const;

export default API_ENDPOINTS;

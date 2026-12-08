// src/lib/services/index.ts
// Barrel export for all services

export * from './synonymService';
export * from './whiteboard-api.service';

// Book Services
export * from './bookSync.service';

// Credit Services
export * from './credits/creditsUsage.service';

// Compliance & Legal
export * from './compliance.service';

// User Preferences
export * from './preferences.service';

// API Infrastructure
export * from './api.client';
export * from './api.events';

// Audio Services (Legacy audio-player kept for potential future use)
export * from './tts/audio-player.service';

// Note: navigationService.ts is NOT migrated - use Next.js router instead

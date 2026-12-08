/**
 * Unit tests for CMS Zod schemas — specifically the update schema's
 * handling of public asset URLs including the new publicCoverUrl field.
 *
 * @since Story ch01 channel-cover-foundation
 */

import { describe, it, expect } from 'vitest';
import { updateChannelBookSchema } from '@/lib/api/schemas/cms.schemas';

describe('updateChannelBookSchema', () => {
  it('accepts a valid publicCoverUrl', () => {
    const result = updateChannelBookSchema.safeParse({
      publicCoverUrl: 'https://example.supabase.co/storage/v1/object/public/featured-book-assets/kids/my-book/cover.png',
    });
    expect(result.success).toBe(true);
  });

  it('accepts null to clear publicCoverUrl', () => {
    const result = updateChannelBookSchema.safeParse({ publicCoverUrl: null });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.publicCoverUrl).toBeNull();
  });

  it('rejects a non-URL string for publicCoverUrl', () => {
    const result = updateChannelBookSchema.safeParse({ publicCoverUrl: 'not-a-url' });
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields in strict mode', () => {
    const result = updateChannelBookSchema.safeParse({
      publicCoverUrl: 'https://example.com/cover.jpg',
      unknownField: 'nope',
    });
    expect(result.success).toBe(false);
  });

  it('omits publicCoverUrl from parsed data when not provided', () => {
    const result = updateChannelBookSchema.safeParse({ slug: 'foo' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty('publicCoverUrl');
    }
  });
});

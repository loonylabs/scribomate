/**
 * Collection Memberships API
 *
 * GET /api/collections/memberships - Returns all {bookId, collectionId} pairs for auth user.
 *   Powers the quick-assign checkmarks in the Plot Manager UI.
 *
 * @since Plot Management - Collection System
 */

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { logger } from '@/lib/logging';
import { errors } from '@/lib/api';
import { createCollectionItemRepository } from '@/repositories/collection-item.repository';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return errors.unauthorized();
    }

    const itemRepo = createCollectionItemRepository();
    const memberships = await itemRepo.loadMembershipsByUserId(user.id);

    return NextResponse.json({ success: true, memberships });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to load collection memberships', {
      context: 'GET /api/collections/memberships',
      error: errorMessage,
    });
    return errors.internal('Internal server error');
  }
}

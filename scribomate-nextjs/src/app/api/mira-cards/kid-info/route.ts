/**
 * PUT /api/mira-cards/kid-info
 *
 * Updates `user_profiles.last_kid_name` and/or `last_kid_age`. Used by the
 * inline chip "Für: Name, Alter [ändern]" ("for: name, age [change]") — saves so future Mira sessions
 * pre-fill with the same values.
 */

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { updateKidInfoRequestSchema } from '@/lib/api/schemas/miraCards.schemas';
import { logger } from '@/lib/logging';

export async function PUT(request: NextRequest) {
  let body: { name?: string; age?: number };
  try {
    body = updateKidInfoRequestSchema.parse(await request.json());
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json({ error: 'Invalid request', issues: err.issues }, { status: 400 });
    }
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  if (body.name === undefined && body.age === undefined) {
    return NextResponse.json({ error: 'Provide at least one of name, age' }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const updates: { last_kid_name?: string; last_kid_age?: number } = {};
  if (body.name !== undefined) updates.last_kid_name = body.name;
  if (body.age !== undefined) updates.last_kid_age = body.age;

  const { error } = await supabase
    .from('user_profiles')
    .update(updates)
    .eq('id', user.id);

  if (error) {
    logger.error('[mira-cards/kid-info] Update error', {
      context: 'miraKidInfo',
      error: error.message,
      metadata: { userId: user.id },
    });
    return NextResponse.json({ error: 'Failed to update' }, { status: 500 });
  }

  return NextResponse.json({ success: true, name: body.name, age: body.age });
}

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getValidToken } from '@/lib/services/oauth/oauthTokenStorage.service';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const token = await getValidToken(supabase, user.id, 'google');

  if (!token) {
    return NextResponse.json(
      {
        error: 'Unauthorized',
        code: 'OAUTH_PROVIDER_RECONNECT_REQUIRED',
        provider: 'google',
        message: 'Google Drive access not configured or expired. Please reconnect to continue.',
      },
      { status: 401 }
    );
  }

  // expiresAt is 55 min from now (conservative — server refreshes at <5 min remaining)
  return NextResponse.json({ token, expiresAt: Date.now() + 55 * 60 * 1000 });
}

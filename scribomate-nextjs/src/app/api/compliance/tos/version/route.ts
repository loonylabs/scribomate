/**
 * ToS Version API
 *
 * GET /api/compliance/tos/version
 * Returns the current ToS version (public endpoint).
 */

import { NextResponse } from 'next/server';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';

export async function GET() {
  return NextResponse.json({
    version: CURRENT_TOS_VERSION,
    effectiveDate: CURRENT_TOS_VERSION,
  });
}

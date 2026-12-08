/**
 * "Google Drive not connected" response for routes with a flat `{ error: string }` body.
 *
 * Same contract as `errors.gdriveReconnectRequired()` (403 + `X-GDrive-Reconnect: required`,
 * which makes `apiFetch` raise the global `GDriveReconnectModal`), but keeps the flat body
 * the upload routes use everywhere else: their client hooks (`useImageUpload`,
 * `useUserAudio`, `useUserVideos`) show `body.error` inline and expect a string — the
 * central envelope's `{ error: { code, message } }` would surface as "[object Object]".
 */

import { NextResponse } from 'next/server';

export const GDRIVE_NOT_CONNECTED_MESSAGE =
  'Google Drive access not configured or token expired. Please reconnect Google in Settings.';

export function gdriveReconnectRequiredFlat(
  message: string = GDRIVE_NOT_CONNECTED_MESSAGE,
): NextResponse<{ error: string; code: 'GDRIVE_RECONNECT_REQUIRED' }> {
  return NextResponse.json(
    { error: message, code: 'GDRIVE_RECONNECT_REQUIRED' as const },
    { status: 403, headers: { 'X-GDrive-Reconnect': 'required' } },
  );
}

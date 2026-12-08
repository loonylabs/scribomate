'use client';

/**
 * Shown instead of an empty sign-in dialog when both login methods are switched
 * off (NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=false and no NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN).
 * Aimed at the developer who cloned the repo, hence plain English.
 */

import React from 'react';

export function NoLoginMethodsNotice() {
  return (
    <div
      role="alert"
      className="rounded-xl border border-border bg-highlight p-4 text-sm text-text-secondary"
    >
      No sign-in method is enabled. Set <code>NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true</code> in{' '}
      <code>.env.local</code> for email + password login, or{' '}
      <code>NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true</code> after configuring Google OAuth in
      Supabase, then restart the dev server.
    </div>
  );
}

export default NoLoginMethodsNotice;

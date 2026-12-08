/**
 * Email + password sign-in (local / self-hosted setups).
 *
 * The check runs on a separate, non-persisting client so the app never sees a
 * session it is about to take back: a pending account is refused BEFORE
 * AuthContext gets a SIGNED_IN event. Otherwise every LoginModal host that
 * reacts to the session (ProfileButton swaps to the avatar, GlobalLoginModal
 * closes and redirects) would unmount the form before it could say why.
 */

import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  signInWithPasswordChecked,
  isApprovedForApp,
  toSafeInternalPath,
} from '@/lib/auth/passwordSignIn';

const SESSION = { access_token: 'access-1', refresh_token: 'refresh-1' };
const USER = { id: 'user-1', email: 'someone@example.test' };

interface ProbeOptions {
  signInError?: { code?: string; message: string; status?: number } | null;
  profile?: { account_status: string | null; role: string | null } | null;
  profileError?: { message: string } | null;
}

function makeProbe(opts: ProbeOptions = {}) {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: opts.profile === undefined ? { account_status: 'approved', role: 'user' } : opts.profile,
    error: opts.profileError ?? null,
  });
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const signInWithPassword = vi.fn().mockResolvedValue(
    opts.signInError
      ? { data: { user: null, session: null }, error: opts.signInError }
      : { data: { user: USER, session: SESSION }, error: null },
  );
  const signOut = vi.fn().mockResolvedValue({ error: null });
  const client = { auth: { signInWithPassword, signOut }, from } as unknown as SupabaseClient;
  return { client, signInWithPassword, signOut, from, select, eq };
}

function makeApp(setSessionError: { message: string } | null = null) {
  const setSession = vi.fn().mockResolvedValue({ data: {}, error: setSessionError });
  const client = { auth: { setSession } } as unknown as SupabaseClient;
  return { client, setSession };
}

describe('signInWithPasswordChecked', () => {
  it('hands the session to the app client for an approved user', async () => {
    const probe = makeProbe();
    const app = makeApp();

    const outcome = await signInWithPasswordChecked(' someone@example.test ', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'signed-in' });
    expect(probe.signInWithPassword).toHaveBeenCalledWith({
      email: 'someone@example.test',
      password: 'pw',
    });
    expect(probe.from).toHaveBeenCalledWith('user_profiles');
    expect(probe.eq).toHaveBeenCalledWith('id', USER.id);
    expect(app.setSession).toHaveBeenCalledWith(SESSION);
    // Signing the probe out would revoke the refresh token the app now owns.
    expect(probe.signOut).not.toHaveBeenCalled();
  });

  it('lets an admin in even while the account itself is still pending', async () => {
    const probe = makeProbe({ profile: { account_status: 'pending', role: 'admin' } });
    const app = makeApp();

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'signed-in' });
    expect(app.setSession).toHaveBeenCalled();
  });

  it('refuses a pending user without ever giving the app a session', async () => {
    const probe = makeProbe({ profile: { account_status: 'pending', role: 'user' } });
    const app = makeApp();

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'pending-approval' });
    expect(app.setSession).not.toHaveBeenCalled();
    // The probe session is revoked server-side, not left dangling.
    expect(probe.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('treats a missing profile row as pending, like the proxy does', async () => {
    const probe = makeProbe({ profile: null });
    const app = makeApp();

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'pending-approval' });
    expect(app.setSession).not.toHaveBeenCalled();
  });

  it('maps wrong credentials and never reads the profile', async () => {
    const probe = makeProbe({
      signInError: { code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 },
    });
    const app = makeApp();

    const outcome = await signInWithPasswordChecked('a@b.test', 'wrong', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'invalid-credentials' });
    expect(probe.from).not.toHaveBeenCalled();
    expect(app.setSession).not.toHaveBeenCalled();
  });

  it('maps wrong credentials from a server that sends no error code', async () => {
    const probe = makeProbe({
      signInError: { message: 'Invalid login credentials', status: 400 },
    });

    const outcome = await signInWithPasswordChecked('a@b.test', 'wrong', {
      probe: probe.client,
      app: makeApp().client,
    });

    expect(outcome).toEqual({ kind: 'invalid-credentials' });
  });

  it('maps an unconfirmed email address', async () => {
    const probe = makeProbe({
      signInError: { code: 'email_not_confirmed', message: 'Email not confirmed', status: 400 },
    });

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: makeApp().client,
    });

    expect(outcome).toEqual({ kind: 'email-not-confirmed' });
  });

  it('reports anything else (e.g. Supabase not running) as a generic failure', async () => {
    const probe = makeProbe({ signInError: { message: 'Failed to fetch', status: 0 } });

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: makeApp().client,
    });

    expect(outcome).toEqual({ kind: 'failed' });
  });

  it('fails closed when the profile cannot be read, and revokes the probe session', async () => {
    const probe = makeProbe({ profileError: { message: 'boom' } });
    const app = makeApp();

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'failed' });
    expect(app.setSession).not.toHaveBeenCalled();
    expect(probe.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('reports a failed hand-over instead of claiming success', async () => {
    const probe = makeProbe();
    const app = makeApp({ message: 'invalid JWT' });

    const outcome = await signInWithPasswordChecked('a@b.test', 'pw', {
      probe: probe.client,
      app: app.client,
    });

    expect(outcome).toEqual({ kind: 'failed' });
    // Nobody owns the session now, so it is revoked rather than left behind.
    expect(probe.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });
});

describe('isApprovedForApp', () => {
  it.each([
    [{ account_status: 'approved', role: 'user' }, true],
    [{ account_status: 'pending', role: 'admin' }, true],
    [{ account_status: 'pending', role: 'moderator' }, true],
    [{ account_status: 'pending', role: 'user' }, false],
    [{ account_status: null, role: null }, false],
    [null, false],
  ])('%j -> %s', (profile, expected) => {
    expect(isApprovedForApp(profile)).toBe(expected);
  });
});

describe('toSafeInternalPath', () => {
  it.each([
    ['/dashboard', '/dashboard'],
    ['/channels/kids?x=1', '/channels/kids?x=1'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['dashboard', '/'],
    ['', '/'],
    [null, '/'],
    [undefined, '/'],
  ])('%s -> %s', (input, expected) => {
    expect(toSafeInternalPath(input)).toBe(expected);
  });
});

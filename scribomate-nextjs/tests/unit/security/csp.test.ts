import { describe, it, expect } from 'vitest';
import { buildContentSecurityPolicy } from '@/lib/security/csp';

function directive(policy: string, name: string): string[] {
  const d = policy.split('; ').find((p) => p.startsWith(`${name} `));
  return d ? d.split(' ').slice(1) : [];
}

const prod = (supabaseUrl: string | undefined) =>
  buildContentSecurityPolicy({ nodeEnv: 'production', supabaseUrl });

describe('buildContentSecurityPolicy (production)', () => {
  it('allows a local Supabase origin for HTTP and Realtime', () => {
    const connect = directive(prod('http://127.0.0.1:54321'), 'connect-src');
    expect(connect).toContain('http://127.0.0.1:54321');
    expect(connect).toContain('ws://127.0.0.1:54321');
  });

  it('allows a hosted Supabase origin for HTTP and Realtime', () => {
    const connect = directive(prod('https://abc.supabase.co'), 'connect-src');
    expect(connect).toContain('https://abc.supabase.co');
    expect(connect).toContain('wss://abc.supabase.co');
  });

  it('uses only the origin, dropping path, query and credentials', () => {
    const connect = directive(prod('https://u:p@abc.supabase.co/rest/v1?x=1'), 'connect-src');
    expect(connect).toContain('https://abc.supabase.co');
    expect(connect.join(' ')).not.toMatch(/rest\/v1|u:p|x=1/);
  });

  it('adds the origin to img-src and media-src too', () => {
    const policy = prod('http://127.0.0.1:54321');
    expect(directive(policy, 'img-src')).toContain('http://127.0.0.1:54321');
    expect(directive(policy, 'media-src')).toContain('http://127.0.0.1:54321');
  });

  it('keeps upgrade-insecure-requests for https/unset, drops it for a plain-http origin', () => {
    expect(prod(undefined)).toContain('upgrade-insecure-requests');
    expect(prod('https://abc.supabase.co')).toContain('upgrade-insecure-requests');
    expect(prod('http://192.168.1.5:54321')).not.toContain('upgrade-insecure-requests');
  });

  it.each([undefined, '', 'garbage', 'ftp://x.example', 'javascript:alert(1)', 'http://'])(
    'falls back to the baseline policy for %j',
    (bad) => {
      const baseline = prod(undefined);
      expect(prod(bad)).toBe(baseline);
      expect(directive(baseline, 'connect-src')).toEqual([
        "'self'",
        'https://*.supabase.co',
        'wss://*.supabase.co',
        'https://www.googleapis.com',
        'https://accounts.google.com',
        'blob:',
      ]);
    },
  );

  it.each([
    'http://*',
    'http://%2a',
    'https://*.example.com',
    'https://a.com%3Bscript-src',
    'http://a.com;b',
    'http://a.com,b',
    "http://a'b.com",
    'http://127.0.0.1:0',
    'http://127.0.0.1:99999',
    'https://abc.supabase.co.',
    'https://a..com',
  ])('rejects hostile or malformed host %j (equals baseline)', (bad) => {
    expect(prod(bad)).toBe(prod(undefined));
  });

  it.each([
    ['http://127.0.0.1:54321', 'http://127.0.0.1:54321'],
    ['http://[::1]:54321', 'http://[::1]:54321'],
    ['https://xn--bcher-kva.example', 'https://xn--bcher-kva.example'],
    ['https://abc.supabase.co', 'https://abc.supabase.co'],
  ])('still accepts valid %j', (url, origin) => {
    expect(directive(prod(url), 'connect-src')).toContain(origin);
  });

  it.each([undefined, 'garbage', 'http://127.0.0.1:54321', 'https://abc.supabase.co'])(
    'never has a bare wildcard or http(s)/ws(s) scheme-only source in connect-src (%j)',
    (url) => {
      for (const src of directive(prod(url), 'connect-src')) {
        expect(src).not.toBe('*');
        expect(src).not.toMatch(/^(https?|wss?):\/?\/?$/i);
      }
    },
  );
});

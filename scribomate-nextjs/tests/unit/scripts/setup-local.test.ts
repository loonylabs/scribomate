import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as setup from '../../../scripts/setup-local.mjs';

const STATUS = [
  'A new version of Supabase CLI is available',
  'ANON_KEY="anon-key-from-status"',
  'API_URL="http://127.0.0.1:59321"',
  'DB_URL="postgresql://postgres:postgres@127.0.0.1:59322/postgres"',
  'SERVICE_ROLE_KEY="service-key-from-status"',
  'S3_PROTOCOL_REGION="local"',
  '',
].join('\n');

const EXAMPLE = [
  '# header',
  'NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY=your-local-anon-key-from-supabase-status',
  'SUPABASE_SERVICE_ROLE_KEY=your-local-service-role-key-from-supabase-status',
  'NEXT_PUBLIC_APP_URL=http://localhost:3000',
  'INTERNAL_PROXY_SECRET=',
  'STORAGE_TOKEN_ENCRYPTION_KEY=',
  '# NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=false',
  'GOOGLE_CLOUD_PROJECT=your-gcp-project-id',
  '',
].join('\n');

const VALUES = {
  supabaseUrl: 'http://127.0.0.1:59321',
  anonKey: 'anon-key-from-status',
  serviceRoleKey: 'service-key-from-status',
  port: 3300,
  internalProxySecret: 'a'.repeat(64),
  storageTokenKey: 'b'.repeat(64),
};

describe('parseSupabaseEnv', () => {
  it('strips the quotes and ignores non-assignment lines', () => {
    const env = setup.parseSupabaseEnv(STATUS);
    expect(env.API_URL).toBe('http://127.0.0.1:59321');
    expect(env.ANON_KEY).toBe('anon-key-from-status');
    expect(env.SERVICE_ROLE_KEY).toBe('service-key-from-status');
    expect(Object.keys(env)).not.toContain('A new version of Supabase CLI is available');
  });

  it('keeps an equals sign inside the value', () => {
    expect(setup.parseSupabaseEnv('X="a=b=="').X).toBe('a=b==');
  });
});

describe('buildEnvLocal', () => {
  it('fills the Supabase values, secrets and the app URL with the chosen port', () => {
    const out = setup.buildEnvLocal(EXAMPLE, VALUES);
    expect(out).toContain('NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:59321\n');
    expect(out).toContain('NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-key-from-status\n');
    expect(out).toContain('SUPABASE_SERVICE_ROLE_KEY=service-key-from-status\n');
    expect(out).toContain('NEXT_PUBLIC_APP_URL=http://localhost:3300\n');
    expect(out).toContain(`INTERNAL_PROXY_SECRET=${'a'.repeat(64)}\n`);
    expect(out).toContain(`STORAGE_TOKEN_ENCRYPTION_KEY=${'b'.repeat(64)}\n`);
  });

  it('enables password login even when the template has it commented out or missing', () => {
    const out = setup.buildEnvLocal(EXAMPLE, VALUES);
    expect(out).toMatch(/^NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true$/m);
    expect(out).toMatch(/^NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=false$/m);
    expect(out).not.toMatch(/^# NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=false$/m);
    const without = setup.buildEnvLocal('NEXT_PUBLIC_APP_URL=x\n', VALUES);
    expect(without).toMatch(/^NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN=true$/m);
  });

  it('leaves unrelated lines untouched', () => {
    const out = setup.buildEnvLocal(EXAMPLE, VALUES);
    expect(out).toContain('# header\n');
    expect(out).toContain('GOOGLE_CLOUD_PROJECT=your-gcp-project-id\n');
  });

  it('throws when a Supabase value is missing instead of writing a half-filled file', () => {
    expect(() => setup.buildEnvLocal(EXAMPLE, { ...VALUES, anonKey: '' })).toThrow(/anonKey/);
  });
});

describe('writeEnvLocal', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'setup-local-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('writes a new file', () => {
    const target = path.join(dir, '.env.local');
    expect(setup.writeEnvLocal(target, 'A=1\n', { force: false }).status).toBe('written');
    expect(fs.readFileSync(target, 'utf8')).toBe('A=1\n');
  });

  it('refuses to overwrite an existing file without force', () => {
    const target = path.join(dir, '.env.local');
    fs.writeFileSync(target, 'MINE=1\n');
    expect(setup.writeEnvLocal(target, 'A=1\n', { force: false }).status).toBe('exists');
    expect(fs.readFileSync(target, 'utf8')).toBe('MINE=1\n');
  });

  it('with force, backs the old file up before overwriting', () => {
    const target = path.join(dir, '.env.local');
    fs.writeFileSync(target, 'MINE=1\n');
    const res = setup.writeEnvLocal(target, 'A=1\n', { force: true });
    expect(res.status).toBe('replaced');
    expect(fs.readFileSync(target, 'utf8')).toBe('A=1\n');
    expect(fs.readFileSync(res.backup as string, 'utf8')).toBe('MINE=1\n');
  });
});

describe('checkNodeVersion', () => {
  it('accepts the pinned major and newer, rejects older', () => {
    expect(setup.nodeVersionOk('22.23.4', '22.23.4')).toBe(true);
    expect(setup.nodeVersionOk('24.1.0', '22.23.4')).toBe(true);
    expect(setup.nodeVersionOk('20.11.0', '22.23.4')).toBe(false);
  });
});

describe('uploadVoicePreviews', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'previews-'));
    fs.writeFileSync(path.join(dir, 'a.mp3'), Buffer.from('aaaa'));
    fs.writeFileSync(path.join(dir, 'b.mp3'), Buffer.from('bb'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  function fakeFetch(existing: Array<{ name: string; metadata: { size: number } }>, uploadStatus = 200) {
    const uploads: Array<{ url: string; headers: Record<string, string> }> = [];
    const impl = async (url: string, init: { method: string; headers: Record<string, string> }) => {
      if (url.includes('/object/list/')) return { ok: true, status: 200, json: async () => existing };
      uploads.push({ url, headers: init.headers });
      return { ok: uploadStatus === 200, status: uploadStatus };
    };
    return { impl, uploads };
  }

  it('uploads new files as audio/mpeg with upsert and skips same-size ones', async () => {
    const f = fakeFetch([{ name: 'a.mp3', metadata: { size: 4 } }]);
    const r = await setup.uploadVoicePreviews({ dir, apiUrl: 'http://x', serviceKey: 'k', fetchImpl: f.impl as never, log: () => {} });
    expect(r).toEqual({ uploaded: 1, skipped: 1, failed: 0, total: 2 });
    expect(f.uploads).toHaveLength(1);
    expect(f.uploads[0].url).toBe('http://x/storage/v1/object/tts-voice-previews/b.mp3');
    expect(f.uploads[0].headers['content-type']).toBe('audio/mpeg');
    expect(f.uploads[0].headers['x-upsert']).toBe('true');
  });

  it('re-uploads when the size differs', async () => {
    const f = fakeFetch([{ name: 'a.mp3', metadata: { size: 1 } }]);
    const r = await setup.uploadVoicePreviews({ dir, apiUrl: 'http://x', serviceKey: 'k', fetchImpl: f.impl as never, log: () => {} });
    expect(r.uploaded).toBe(2);
  });

  it('reports failures without throwing', async () => {
    const f = fakeFetch([], 500);
    const r = await setup.uploadVoicePreviews({ dir, apiUrl: 'http://x', serviceKey: 'k', fetchImpl: f.impl as never, log: () => {} });
    expect(r.failed).toBe(2);
    const boom = async () => { throw new Error('down'); };
    const r2 = await setup.uploadVoicePreviews({ dir, apiUrl: 'http://x', serviceKey: 'k', fetchImpl: boom as never, log: () => {} });
    expect(r2.failed).toBeGreaterThan(0);
  });
});

/**
 * One-command local setup: `npm run setup` (from scribomate-nextjs/).
 *
 * Checks Node and Docker, installs dependencies when needed, starts the local Supabase stack,
 * writes .env.local from .env.example (Supabase keys, generated secrets, app URL) and prints how
 * to sign in and open the demo book. Cross-platform: no bash, no openssl.
 * It never starts Docker and never overwrites an existing .env.local unless --force (then it
 * keeps a backup).
 *
 * Flags: --port <n> (app port, default 3000)  --skip-install  --force  --start  --help
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DEMO_EMAIL = 'e2e-approved@scribomate.test';
const DEMO_BOOK_ID = 'de300000-0000-4000-b0d1-000000000001';

// ---------------------------------------------------------------------------------------------
// Pure parts (unit-tested in tests/unit/scripts/setup-local.test.ts)
// ---------------------------------------------------------------------------------------------

/** Parse `supabase status -o env` output: KEY="value" lines; everything else is ignored. */
/** @returns {Record<string, string>} */
export function parseSupabaseEnv(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

/** True when `current` (e.g. 24.1.0) has at least the major version of `pinned` (e.g. 22.23.4). */
export function nodeVersionOk(current, pinned) {
  const major = (v) => parseInt(String(v).trim().replace(/^v/, '').split('.')[0], 10);
  return major(current) >= major(pinned);
}

/** Set KEY=value in the template text: replaces the active line, else a commented one, else appends. */
function setKey(lines, key, value) {
  const active = new RegExp(`^${key}=`);
  const commented = new RegExp(`^#\\s*${key}=`);
  let i = lines.findIndex((l) => active.test(l));
  if (i === -1) i = lines.findIndex((l) => commented.test(l));
  if (i === -1) lines.push(`${key}=${value}`);
  else lines[i] = `${key}=${value}`;
}

/**
 * Build the contents of .env.local from the template text.
 * values: supabaseUrl, anonKey, serviceRoleKey, port, internalProxySecret, storageTokenKey.
 */
export function buildEnvLocal(example, values) {
  for (const k of ['supabaseUrl', 'anonKey', 'serviceRoleKey', 'port', 'internalProxySecret', 'storageTokenKey']) {
    if (!values[k]) throw new Error(`setup: value ${k} is missing - refusing to write a half-filled .env.local`);
  }
  const lines = String(example).replace(/\r\n/g, '\n').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  setKey(lines, 'NEXT_PUBLIC_SUPABASE_URL', values.supabaseUrl);
  setKey(lines, 'NEXT_PUBLIC_SUPABASE_ANON_KEY', values.anonKey);
  setKey(lines, 'SUPABASE_SERVICE_ROLE_KEY', values.serviceRoleKey);
  setKey(lines, 'NEXT_PUBLIC_APP_URL', `http://localhost:${values.port}`);
  setKey(lines, 'INTERNAL_PROXY_SECRET', values.internalProxySecret);
  setKey(lines, 'STORAGE_TOKEN_ENCRYPTION_KEY', values.storageTokenKey);
  setKey(lines, 'NEXT_PUBLIC_ENABLE_PASSWORD_LOGIN', 'true');
  setKey(lines, 'NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN', 'false');
  return lines.join('\n') + '\n';
}

/** Write .env.local; never overwrites without force, and then keeps a timestamped backup. */
/** @returns {{ status: string, backup?: string }} */
export function writeEnvLocal(target, content, { force }) {
  if (!fs.existsSync(target)) {
    fs.writeFileSync(target, content);
    return { status: 'written' };
  }
  if (!force) return { status: 'exists' };
  const backup = `${target}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(target, backup);
  fs.writeFileSync(target, content);
  return { status: 'replaced', backup };
}

const PREVIEW_BUCKET = 'tts-voice-previews';

/**
 * Load the shipped TTS voice previews (supabase/seed-assets/voice-previews/*.mp3) into the local
 * storage bucket, so the voice picker plays without any API key. Idempotent: an object that is
 * already there with the same size is skipped. Never throws - a failure is reported as a warning.
 * `fetchImpl` is injectable for tests. The service key is only sent as a header, never printed.
 * @returns {Promise<{ uploaded: number, skipped: number, failed: number, total: number }>}
 */
export async function uploadVoicePreviews({ dir, apiUrl, serviceKey, fetchImpl = fetch, log = console.log }) {
  const result = { uploaded: 0, skipped: 0, failed: 0, total: 0 };
  try {
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort() : [];
    result.total = files.length;
    if (files.length === 0) {
      log(`No voice previews found in ${dir} - skipped.`);
      return result;
    }
    const headers = { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey };
    const existing = new Map();
    const listRes = await fetchImpl(`${apiUrl}/storage/v1/object/list/${PREVIEW_BUCKET}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ limit: 10000, prefix: '' }),
    });
    if (listRes.ok) {
      for (const o of await listRes.json()) existing.set(o.name, o.metadata?.size ?? o.metadata?.contentLength);
    } else {
      log(`Warning: could not list bucket ${PREVIEW_BUCKET} (HTTP ${listRes.status}); uploading everything.`);
    }
    for (const f of files) {
      const body = fs.readFileSync(path.join(dir, f));
      if (existing.get(f) === body.length) {
        result.skipped++;
        continue;
      }
      const res = await fetchImpl(`${apiUrl}/storage/v1/object/${PREVIEW_BUCKET}/${encodeURIComponent(f)}`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'audio/mpeg', 'x-upsert': 'true' },
        body,
      });
      if (res.ok) result.uploaded++;
      else {
        result.failed++;
        log(`Warning: upload of ${f} failed (HTTP ${res.status}).`);
      }
    }
  } catch (e) {
    result.failed = Math.max(result.failed, 1);
    log(`Warning: voice previews could not be loaded: ${e instanceof Error ? e.message : e}`);
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = { port: 3000, skipInstall: false, force: false, start: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') opts.port = parseInt(argv[++i], 10);
    else if (a.startsWith('--port=')) opts.port = parseInt(a.slice(7), 10);
    else if (a === '--skip-install') opts.skipInstall = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--start') opts.start = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else die(`Unknown option: ${a} (see --help)`);
  }
  if (!Number.isInteger(opts.port) || opts.port < 1 || opts.port > 65535) die('--port needs a number between 1 and 65535');
  return opts;
}

function die(msg) {
  console.error(`\nsetup: ${msg}`);
  process.exit(1);
}

function step(msg) {
  console.log(`\n==> ${msg}`);
}

/** Run a command line through the shell (npm/npx are .cmd files on Windows). */
function sh(cmd, { capture = false, cwd } = {}) {
  return spawnSync(cmd, { shell: true, cwd, stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit', encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log('Usage: npm run setup -- [--port 3000] [--skip-install] [--force] [--start]');
    return;
  }
  const started = Date.now();

  step('Checking Node.js and Docker');
  const pinnedFile = path.join(root, '.node-version');
  const pinned = fs.existsSync(pinnedFile) ? fs.readFileSync(pinnedFile, 'utf8').trim() : '22';
  if (!nodeVersionOk(process.versions.node, pinned)) {
    die(`Node.js ${pinned} (or newer) is required, you run ${process.versions.node}. Install it from https://nodejs.org and try again.`);
  }
  const docker = spawnSync('docker', ['info'], { stdio: 'ignore' });
  if (docker.error || docker.status !== 0) {
    die('Docker does not answer (`docker info` failed). Start Docker Desktop (or the Docker daemon), wait until it is ready, then run `npm run setup` again. Setup never starts Docker itself.');
  }
  console.log(`Node ${process.versions.node}, Docker is running.`);

  if (!opts.skipInstall) {
    const lock = path.join(root, 'package-lock.json');
    const marker = path.join(root, 'node_modules', '.package-lock.json');
    const stale = !fs.existsSync(marker) || (fs.existsSync(lock) && fs.statSync(marker).mtimeMs < fs.statSync(lock).mtimeMs);
    if (stale) {
      step('Installing dependencies (npm ci; also downloads Chromium and ffmpeg)');
      if (sh('npm ci', { cwd: root }).status !== 0) die('npm ci failed.');
    } else {
      step('Dependencies are up to date (node_modules matches package-lock.json)');
    }
  }

  step('Starting local Supabase (the first start pulls about 10 GB of Docker images)');
  if (sh('npx supabase start', { cwd: root }).status !== 0) die('`npx supabase start` failed - see its output above.');

  step('Reading the Supabase connection values');
  const status = sh('npx supabase status -o env', { capture: true, cwd: root });
  if (status.status !== 0) die(`\`npx supabase status -o env\` failed:\n${status.stderr}`);
  const env = parseSupabaseEnv(status.stdout);

  step('Writing .env.local');
  const examplePath = path.join(root, '.env.example');
  const target = path.join(root, '.env.local');
  const content = buildEnvLocal(fs.readFileSync(examplePath, 'utf8'), {
    supabaseUrl: env.API_URL,
    anonKey: env.ANON_KEY,
    serviceRoleKey: env.SERVICE_ROLE_KEY,
    port: opts.port,
    internalProxySecret: crypto.randomBytes(32).toString('hex'),
    storageTokenKey: crypto.randomBytes(32).toString('hex'),
  });
  const res = writeEnvLocal(target, content, { force: opts.force });
  let envNote;
  if (res.status === 'exists') {
    envNote = 'An existing .env.local was kept. Delete it or run `npm run setup -- --force` (keeps a backup) to regenerate it.';
  } else if (res.status === 'replaced') {
    envNote = `.env.local replaced; the old one is saved as ${path.basename(res.backup)}.`;
  } else {
    envNote = '.env.local written.';
  }
  console.log(envNote);

  step('Loading the voice previews into local storage (so the voice picker plays without an API key)');
  const previews = await uploadVoicePreviews({
    dir: path.join(root, 'supabase', 'seed-assets', 'voice-previews'),
    apiUrl: env.API_URL,
    serviceKey: env.SERVICE_ROLE_KEY,
  });
  if (previews.failed > 0) {
    console.log(`Voice previews: ${previews.failed} of ${previews.total} could not be loaded - the picker will be silent for those. Run \`npm run setup\` again to retry; everything else works.`);
  } else {
    console.log(`Voice previews: ${previews.uploaded} uploaded, ${previews.skipped} already there.`);
  }

  // The demo book comes from supabase/seed-demo.sql, which the CLI applies on the first start of
  // a fresh database - no extra step here.
  const base = `http://localhost:${opts.port}`;
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`
============================================================
Setup finished in ${seconds} s.

Start the app:   npm run dev -- --port ${opts.port}
Open (not 127.0.0.1!):  ${base}

Sign in:  e-mail ${DEMO_EMAIL}
          password: see supabase/seed.sql (local-only test password)
          Tick the consent checkbox first - the sign-in button stays
          disabled until you do. Use the e-mail/password form.

Demo book "The Monocle in the Mud" (after sign-in):
  ${base}/whiteboard/conversation?bookId=${DEMO_BOOK_ID}
  Audiobook page: ${base}/listen?bookId=${DEMO_BOOK_ID}

AI generation (new text, images, speech) needs your own billed Google
Cloud project - see "Running it locally", step 5 in the README. Reading
the demo book does not.
============================================================`);

  if (opts.start) {
    step(`Starting the dev server on port ${opts.port} (Ctrl+C stops it)`);
    const child = spawn(`npm run dev -- --port ${opts.port}`, { shell: true, cwd: root, stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();

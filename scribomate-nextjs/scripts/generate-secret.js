#!/usr/bin/env node
/**
 * Generate a cryptographically random secret for env vars.
 *
 * Cross-platform replacement for `openssl rand -hex <bytes>` — works on
 * Windows where openssl is often absent. Uses Node's `crypto.randomBytes`
 * (CSPRNG, same source openssl uses on most systems).
 *
 * Usage:
 *   node scripts/generate-secret.js                     # 32 bytes hex (64 chars), bare output
 *   node scripts/generate-secret.js --bytes 64          # custom length
 *   node scripts/generate-secret.js --label INTERNAL_PROXY_SECRET
 *                                                       # prints `INTERNAL_PROXY_SECRET=<hex>`
 *   node scripts/generate-secret.js --label X --copy    # also copies to clipboard (Windows/macOS)
 *
 * Or via npm script:
 *   npm run generate:secret -- --label INTERNAL_PROXY_SECRET
 */

const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');

function parseArgs(argv) {
  const out = { bytes: 32, label: null, copy: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--bytes' || arg === '-b') {
      out.bytes = parseInt(argv[++i], 10);
    } else if (arg === '--label' || arg === '-l') {
      out.label = argv[++i];
    } else if (arg === '--copy' || arg === '-c') {
      out.copy = true;
    } else if (arg === '--help' || arg === '-h') {
      out.help = true;
    }
  }
  return out;
}

function printHelp() {
  console.log(`Usage: node scripts/generate-secret.js [options]

Options:
  --bytes, -b <n>   Number of random bytes (default: 32 → 64 hex chars)
  --label, -l <s>   Print as "<LABEL>=<hex>" instead of bare hex
  --copy, -c        Copy result to clipboard (Windows: clip, macOS: pbcopy)
  --help, -h        Show this help

Examples:
  node scripts/generate-secret.js
  node scripts/generate-secret.js --label INTERNAL_PROXY_SECRET --copy
  npm run generate:secret -- --label CRON_SECRET
`);
}

function copyToClipboard(text) {
  const platform = process.platform;
  const cmd = platform === 'win32' ? 'clip' : platform === 'darwin' ? 'pbcopy' : 'xclip';
  const args = platform === 'linux' ? ['-selection', 'clipboard'] : [];
  const result = spawnSync(cmd, args, { input: text });
  if (result.error) {
    console.error(`[generate-secret] Clipboard copy failed (${cmd} not found): ${result.error.message}`);
    return false;
  }
  return result.status === 0;
}

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  printHelp();
  process.exit(0);
}

if (!Number.isFinite(args.bytes) || args.bytes < 8 || args.bytes > 512) {
  console.error('[generate-secret] --bytes must be an integer between 8 and 512');
  process.exit(1);
}

const secret = randomBytes(args.bytes).toString('hex');
const output = args.label ? `${args.label}=${secret}` : secret;

console.log(output);

if (args.copy) {
  const ok = copyToClipboard(output);
  if (ok) console.error('[generate-secret] Copied to clipboard');
}

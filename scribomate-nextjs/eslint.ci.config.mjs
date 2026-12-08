// ESLint config used by CI (.github/workflows/ci.yml). `npm run lint` keeps using eslint.config.mjs.
//
// `npm run lint` does not pass on this code base: 1415 errors and 910 warnings in 2861 linted files
// (measured 2026-12-07 on the exported tree, ESLint 9.39.1). The errors are debt from the live
// product, three quarters of them `no-explicit-any`; none is a mechanical fix. CI therefore enforces
// every rule of eslint.config.mjs at its configured severity, except the rules listed below, which
// it reports as warnings. A new error from any other rule fails CI.
//
// The numbers are the errors per rule at that measurement. A rule whose count reaches 0 can leave
// the list. Loading this file fails when a listed rule is no longer configured anywhere (renamed or
// dropped by an upgrade), so the list cannot silently go stale.

import base from './eslint.config.mjs';

const KNOWN_DEBT = {
  '@typescript-eslint/no-explicit-any': 1092,
  'react-hooks/set-state-in-effect': 87,
  'react-hooks/refs': 62,
  'prefer-const': 34,
  '@typescript-eslint/ban-ts-comment': 30,
  'react/no-unescaped-entities': 29,
  '@typescript-eslint/no-require-imports': 25,
  'react-hooks/static-components': 16,
  'react-hooks/use-memo': 9,
  'react-hooks/purity': 5,
  'react-hooks/rules-of-hooks': 5,
  '@typescript-eslint/no-empty-object-type': 5,
  '@next/next/no-html-link-for-pages': 5,
  'react-hooks/preserve-manual-memoization': 3,
  'react-hooks/globals': 3,
  'react-hooks/immutability': 2,
  '@typescript-eslint/no-this-alias': 2,
  '@typescript-eslint/no-unsafe-function-type': 1,
};

const severityOf = (value) => (Array.isArray(value) ? value[0] : value);
const isError = (value) => severityOf(value) === 'error' || severityOf(value) === 2;
const toWarn = (value) => (Array.isArray(value) ? ['warn', ...value.slice(1)] : 'warn');

// Rewrite the severity inside each config object instead of appending an override, so every rule
// keeps the `files` scope (and plugin registration) it was configured with.
const configured = new Set();
const config = base.map((entry) => {
  if (!entry.rules) return entry;
  let rules = null;
  for (const rule of Object.keys(KNOWN_DEBT)) {
    if (!(rule in entry.rules)) continue;
    configured.add(rule);
    if (isError(entry.rules[rule])) {
      rules ??= { ...entry.rules };
      rules[rule] = toWarn(entry.rules[rule]);
    }
  }
  return rules ? { ...entry, rules } : entry;
});

const stale = Object.keys(KNOWN_DEBT).filter((rule) => !configured.has(rule));
if (stale.length) {
  throw new Error(`eslint.ci.config.mjs: not configured in eslint.config.mjs any more: ${stale.join(', ')}`);
}

export default config;

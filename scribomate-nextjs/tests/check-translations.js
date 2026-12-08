#!/usr/bin/env node
/**
 * Translation Analysis & Sync Suite
 *
 * A comprehensive tool for managing i18n translations in the Scribomate project.
 *
 * Features:
 * - Parity check: Ensure EN and DE have identical key structures
 * - Usage analysis: Find keys used in code but missing from JSON
 * - Unused detection: Find keys in JSON that aren't used in code
 * - Structure conflict detection: Warn when a key is both a value and a parent
 * - Auto-fix capabilities: Sync missing keys between languages
 *
 * Usage:
 *   node tests/check-translations.js [options]
 *
 * Options:
 *   --fix          Auto-add missing keys (EN→DE with [TODO], DE→EN with [EN TODO])
 *   --fix-sync     Sync keys bidirectionally (copies actual values)
 *   --verbose      Show all keys in each category
 *   --unused       Focus on unused keys analysis
 *   --json         Output results as JSON
 *   --strict       Exit with error if any issues found (for CI)
 *
 * Examples:
 *   node tests/check-translations.js                    # Basic analysis
 *   node tests/check-translations.js --verbose          # Show all details
 *   node tests/check-translations.js --fix              # Auto-fix missing keys
 *   node tests/check-translations.js --unused --verbose # Focus on cleanup
 */

const fs = require('fs');
const path = require('path');

// ============================================================
// CONFIGURATION
// ============================================================

const CONFIG = {
  localesDir: path.join(__dirname, '../public/locales'),
  srcDir: path.join(__dirname, '../src'),
  languages: ['en', 'de'],
  primaryLanguage: 'en',
  secondaryLanguage: 'de',
  translationFile: 'common.json',
  // Directories to skip when scanning for usage
  skipDirs: ['node_modules', '.next', 'tests', '.git', 'dist'],
  // File extensions to scan
  scanExtensions: ['.ts', '.tsx', '.js', '.jsx'],
  // Patterns to find translation key usage
  usagePatterns: [
    // t('key') or t("key") - standard usage
    /\bt\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*\)/g,
    // t('key', ...) - with options/fallback
    /\bt\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*,/g,
    // rawT('key') - raw translation usage
    /rawT\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*\)/g,
    // rawT('key', ...) - with options
    /rawT\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*,/g,
    // i18nKey="key" - JSX attribute syntax
    /i18nKey\s*=\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    // i18nKey: 'key' - Object property syntax (entity configs)
    /i18nKey\s*:\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    // labelKey/descriptionKey: 'key' - Step config pattern
    /(?:label|description|title)Key\s*:\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    // Trans component with i18nKey
    /<Trans[^>]+i18nKey\s*=\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
  ],
  // Keys that are known to be dynamically used (won't be flagged as unused)
  dynamicKeyPrefixes: [
    'bookType.types.',
    'bookType.descriptions.',
    'bookManagement.bookTypes.',
    'bookManagement.entryStrategies.',
    'whiteboard.strategies.',
    'whiteboard.phases.',
    'whiteboard.userType.',
    'whiteboard.initialOptions.',
    'whiteboard.dialog_entry.',  // welcome messages via option.welcomeMessageKey
    'language.',
    'modelSelector.badges.',
  ],
};

// ============================================================
// ARGUMENT PARSING
// ============================================================

const args = process.argv.slice(2);
const OPTIONS = {
  fix: args.includes('--fix'),
  fixSync: args.includes('--fix-sync'),
  verbose: args.includes('--verbose'),
  unused: args.includes('--unused'),
  json: args.includes('--json'),
  strict: args.includes('--strict'),
  help: args.includes('--help') || args.includes('-h'),
};

// ============================================================
// UTILITIES
// ============================================================

/**
 * Recursively extract all keys from a nested object
 * @param {object} obj - The object to extract keys from
 * @param {string} prefix - Current key prefix
 * @returns {string[]} Array of dot-notation keys
 */
function getKeys(obj, prefix = '') {
  let keys = [];
  for (const key in obj) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
      keys = keys.concat(getKeys(obj[key], fullKey));
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

/**
 * Get all parent keys for a given key
 * @param {string} key - The full key path
 * @returns {string[]} Array of parent keys
 */
function getParentKeys(key) {
  const parts = key.split('.');
  const parents = [];
  for (let i = 1; i < parts.length; i++) {
    parents.push(parts.slice(0, i).join('.'));
  }
  return parents;
}

/**
 * Set a nested value in an object
 * @param {object} obj - The object to modify
 * @param {string} path - Dot-notation path
 * @param {*} value - Value to set
 */
function setNestedValue(obj, pathStr, value) {
  const parts = pathStr.split('.');
  let current = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (current[parts[i]] === undefined) {
      current[parts[i]] = {};
    } else if (typeof current[parts[i]] !== 'object') {
      // Structure conflict: parent is a value, not an object
      console.warn(`⚠️  Structure conflict: "${parts.slice(0, i + 1).join('.')}" is a value, cannot add child key`);
      return false;
    }
    current = current[parts[i]];
  }
  current[parts[parts.length - 1]] = value;
  return true;
}

/**
 * Get a nested value from an object
 * @param {object} obj - The object to read from
 * @param {string} path - Dot-notation path
 * @returns {*} The value or undefined
 */
function getNestedValue(obj, pathStr) {
  const parts = pathStr.split('.');
  let current = obj;
  for (const part of parts) {
    if (current === undefined || current === null) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Check if a key might be dynamically used
 * @param {string} key - The translation key
 * @returns {boolean}
 */
function isDynamicKey(key) {
  return CONFIG.dynamicKeyPrefixes.some(prefix => key.startsWith(prefix));
}

/**
 * Format a list for display
 * @param {string[]} items - Items to display
 * @param {number} limit - Max items to show (0 = all)
 * @returns {string}
 */
function formatList(items, limit = 15) {
  if (OPTIONS.verbose || limit === 0) {
    return items.map(k => `  - ${k}`).join('\n');
  }
  const shown = items.slice(0, limit);
  const remaining = items.length - limit;
  let output = shown.map(k => `  - ${k}`).join('\n');
  if (remaining > 0) {
    output += `\n  ... and ${remaining} more`;
  }
  return output;
}

// ============================================================
// ANALYSIS FUNCTIONS
// ============================================================

/**
 * Load translation files for all languages
 * @returns {object} Map of language code to parsed JSON
 */
function loadTranslations() {
  const translations = {};
  for (const lang of CONFIG.languages) {
    const filePath = path.join(CONFIG.localesDir, lang, CONFIG.translationFile);
    try {
      translations[lang] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
      console.error(`❌ Failed to load ${lang}/${CONFIG.translationFile}: ${error.message}`);
      process.exit(1);
    }
  }
  return translations;
}

/**
 * Check parity between two language files
 * @param {object} translations - Map of language to parsed JSON
 * @returns {object} Analysis results
 */
function checkParity(translations) {
  const en = translations[CONFIG.primaryLanguage];
  const de = translations[CONFIG.secondaryLanguage];

  const enKeys = new Set(getKeys(en));
  const deKeys = new Set(getKeys(de));

  const missingInDe = [...enKeys].filter(k => !deKeys.has(k)).sort();
  const missingInEn = [...deKeys].filter(k => !enKeys.has(k)).sort();

  return {
    enCount: enKeys.size,
    deCount: deKeys.size,
    missingInDe,
    missingInEn,
    inSync: missingInDe.length === 0 && missingInEn.length === 0,
  };
}

/**
 * Detect structure conflicts (key is both a value and has children)
 * Note: i18next supports keys that are both values and have children.
 * For example: genre.field.name = "Name" and genre.field.name.placeholder = "..."
 * This is valid but can be confusing. We flag only truly problematic cases.
 *
 * @param {object} translations - Map of language to parsed JSON
 * @returns {object} { valid: [], problematic: [] }
 */
function detectStructureConflicts(translations) {
  const valid = [];      // Known valid patterns (field.x + field.x.placeholder)
  const problematic = []; // Potentially problematic conflicts

  // Known valid child key patterns (these are intentional i18next patterns)
  // These patterns indicate that parent.child is expected (e.g., field + field.placeholder)
  const validChildPatterns = [
    '.placeholder',            // Input field placeholders
    '.description',            // Field descriptions
    '.female',                 // TTS/gender options
    '.male',                   // TTS/gender options
    '.female.description',     // Option descriptions
    '.male.description',       // Option descriptions
    '.german',                 // Language options
    '.english',                // Language options
    '.german.description',     // Option descriptions
    '.english.description',    // Option descriptions
  ];

  for (const lang of CONFIG.languages) {
    const keys = getKeys(translations[lang]);
    const keySet = new Set(keys);

    for (const key of keys) {
      const parents = getParentKeys(key);
      for (const parent of parents) {
        if (keySet.has(parent)) {
          // Check if this is a known valid pattern
          const suffix = key.slice(parent.length);
          const isValidPattern = validChildPatterns.some(p => suffix === p);

          const entry = `${parent} (${lang})`;
          if (isValidPattern) {
            if (!valid.includes(entry)) valid.push(entry);
          } else {
            if (!problematic.includes(entry)) problematic.push(entry);
          }
        }
      }
    }
  }

  return { valid: valid.sort(), problematic: problematic.sort() };
}

/**
 * Scan codebase for translation key usage
 * @returns {Map<string, string[]>} Map of key to list of files using it
 */
function scanCodeUsage() {
  const usageMap = new Map();

  function scanFile(filePath) {
    const content = fs.readFileSync(filePath, 'utf8');
    const relativePath = path.relative(CONFIG.srcDir, filePath);

    for (const pattern of CONFIG.usagePatterns) {
      const regex = new RegExp(pattern.source, pattern.flags);
      let match;
      while ((match = regex.exec(content)) !== null) {
        const key = match[1];
        if (!usageMap.has(key)) {
          usageMap.set(key, []);
        }
        if (!usageMap.get(key).includes(relativePath)) {
          usageMap.get(key).push(relativePath);
        }
      }
    }
  }

  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!CONFIG.skipDirs.includes(entry.name)) {
          scanDir(fullPath);
        }
      } else if (CONFIG.scanExtensions.some(ext => entry.name.endsWith(ext))) {
        scanFile(fullPath);
      }
    }
  }

  scanDir(CONFIG.srcDir);
  return usageMap;
}

/**
 * Analyze translation usage
 * @param {object} translations - Map of language to parsed JSON
 * @param {Map} usageMap - Map of key to files using it
 * @returns {object} Analysis results
 */
function analyzeUsage(translations, usageMap) {
  const definedKeys = new Set(getKeys(translations[CONFIG.primaryLanguage]));
  const usedKeys = new Set(usageMap.keys());

  // Keys used in code but not defined
  const missingKeys = [...usedKeys].filter(key => {
    if (definedKeys.has(key)) return false;
    // Check if any defined key starts with this (parent access pattern)
    for (const defKey of definedKeys) {
      if (defKey.startsWith(key + '.')) return false;
    }
    return true;
  }).sort();

  // Keys defined but not used in code
  const unusedKeys = [...definedKeys].filter(key => {
    // Check if exactly used
    if (usedKeys.has(key)) return false;
    // Check if used as parent
    for (const usedKey of usedKeys) {
      if (key.startsWith(usedKey + '.')) return false;
    }
    // Check for dynamic usage patterns
    if (isDynamicKey(key)) return false;
    return true;
  }).sort();

  // Categorize unused keys by prefix
  const unusedByCategory = {};
  for (const key of unusedKeys) {
    const category = key.split('.')[0];
    if (!unusedByCategory[category]) {
      unusedByCategory[category] = [];
    }
    unusedByCategory[category].push(key);
  }

  return {
    usedCount: usedKeys.size,
    definedCount: definedKeys.size,
    missingKeys,
    missingWithFiles: missingKeys.map(key => ({
      key,
      files: usageMap.get(key) || [],
    })),
    unusedKeys,
    unusedByCategory,
  };
}

// ============================================================
// FIX FUNCTIONS
// ============================================================

/**
 * Auto-fix missing keys by syncing between languages
 * @param {object} translations - Map of language to parsed JSON
 * @param {object} parityResult - Result from checkParity
 * @param {boolean} syncValues - If true, copy actual values; if false, add TODO markers
 */
function fixParity(translations, parityResult, syncValues = false) {
  const en = translations[CONFIG.primaryLanguage];
  const de = translations[CONFIG.secondaryLanguage];
  let enAdded = 0;
  let deAdded = 0;

  // Add missing keys to DE
  for (const key of parityResult.missingInDe) {
    const enValue = getNestedValue(en, key);
    const deValue = syncValues ? enValue : `[TODO] ${enValue}`;
    if (setNestedValue(de, key, deValue)) {
      deAdded++;
    }
  }

  // Add missing keys to EN
  for (const key of parityResult.missingInEn) {
    const deValue = getNestedValue(de, key);
    const enValue = syncValues ? deValue : `[EN TODO] ${deValue}`;
    if (setNestedValue(en, key, enValue)) {
      enAdded++;
    }
  }

  // Save files
  const enPath = path.join(CONFIG.localesDir, CONFIG.primaryLanguage, CONFIG.translationFile);
  const dePath = path.join(CONFIG.localesDir, CONFIG.secondaryLanguage, CONFIG.translationFile);

  fs.writeFileSync(enPath, JSON.stringify(en, null, 2) + '\n', 'utf8');
  fs.writeFileSync(dePath, JSON.stringify(de, null, 2) + '\n', 'utf8');

  return { enAdded, deAdded };
}

// ============================================================
// OUTPUT FUNCTIONS
// ============================================================

function printHeader() {
  if (OPTIONS.json) return;
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║           Translation Analysis & Sync Suite                ║');
  console.log('╚════════════════════════════════════════════════════════════╝');

  if (OPTIONS.fix) console.log('\n🔧 FIX MODE: Will add TODO markers for missing keys');
  if (OPTIONS.fixSync) console.log('\n🔄 SYNC MODE: Will copy actual values for missing keys');
  if (OPTIONS.verbose) console.log('📝 VERBOSE MODE: Showing all details');
  if (OPTIONS.unused) console.log('🧹 UNUSED FOCUS: Highlighting cleanup opportunities');
  if (OPTIONS.strict) console.log('⚠️  STRICT MODE: Will exit with error on issues');
}

function printParityResults(parity) {
  if (OPTIONS.json) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  1. LANGUAGE PARITY CHECK');
  console.log('═'.repeat(60));

  console.log(`\n  EN keys: ${parity.enCount}`);
  console.log(`  DE keys: ${parity.deCount}`);

  if (parity.inSync) {
    console.log('\n  ✅ Languages are perfectly in sync!');
  } else {
    if (parity.missingInDe.length > 0) {
      console.log(`\n  ❌ Missing in DE (${parity.missingInDe.length}):`);
      console.log(formatList(parity.missingInDe));
    }
    if (parity.missingInEn.length > 0) {
      console.log(`\n  ❌ Missing in EN (${parity.missingInEn.length}):`);
      console.log(formatList(parity.missingInEn));
    }
  }
}

function printConflictResults(conflicts) {
  if (OPTIONS.json) return;

  const { valid, problematic } = conflicts;

  // Only show if there are problematic conflicts or in verbose mode
  if (problematic.length === 0 && !OPTIONS.verbose) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  STRUCTURE ANALYSIS');
  console.log('═'.repeat(60));

  if (problematic.length > 0) {
    console.log('\n  ⚠️  Potentially problematic conflicts:');
    console.log('  (Keys that are both values and have non-standard children)');
    console.log(formatList(problematic, 0));
  }

  if (OPTIONS.verbose && valid.length > 0) {
    console.log(`\n  ℹ️  Valid nested patterns: ${valid.length}`);
    console.log('  (field + field.placeholder is intentional i18next pattern)');
  }

  if (problematic.length === 0) {
    console.log('\n  ✅ No problematic structure conflicts!');
  }
}

function printUsageResults(usage) {
  if (OPTIONS.json) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  2. CODE USAGE ANALYSIS');
  console.log('═'.repeat(60));

  console.log(`\n  Keys used in code: ${usage.usedCount}`);
  console.log(`  Keys defined in JSON: ${usage.definedCount}`);

  if (usage.missingKeys.length > 0) {
    console.log(`\n  ❌ Used in code but NOT defined (${usage.missingKeys.length}):`);
    if (OPTIONS.verbose) {
      for (const item of usage.missingWithFiles) {
        console.log(`  - ${item.key}`);
        for (const file of item.files.slice(0, 3)) {
          console.log(`      └─ ${file}`);
        }
        if (item.files.length > 3) {
          console.log(`      └─ ... and ${item.files.length - 3} more files`);
        }
      }
    } else {
      console.log(formatList(usage.missingKeys));
    }
  } else {
    console.log('\n  ✅ All used keys are defined!');
  }
}

function printUnusedResults(usage) {
  if (OPTIONS.json) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  3. UNUSED KEYS (Cleanup Candidates)');
  console.log('═'.repeat(60));

  if (usage.unusedKeys.length === 0) {
    console.log('\n  ✅ No unused keys found!');
    return;
  }

  console.log(`\n  ⚠️  Potentially unused keys: ${usage.unusedKeys.length}`);
  console.log('  (Note: Some may be used dynamically via template literals)');

  // Show by category
  const categories = Object.keys(usage.unusedByCategory).sort();
  for (const cat of categories) {
    const keys = usage.unusedByCategory[cat];
    console.log(`\n  📁 ${cat} (${keys.length} keys):`);
    if (OPTIONS.verbose || OPTIONS.unused) {
      for (const key of keys.slice(0, OPTIONS.verbose ? undefined : 10)) {
        console.log(`     - ${key}`);
      }
      if (!OPTIONS.verbose && keys.length > 10) {
        console.log(`     ... and ${keys.length - 10} more`);
      }
    }
  }

  if (!OPTIONS.verbose && !OPTIONS.unused) {
    console.log('\n  💡 Run with --unused --verbose to see all unused keys');
  }
}

function printFixResults(fixResult) {
  if (OPTIONS.json) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  🔧 FIX RESULTS');
  console.log('═'.repeat(60));

  console.log(`\n  ✅ Added ${fixResult.enAdded} keys to EN`);
  console.log(`  ✅ Added ${fixResult.deAdded} keys to DE`);
}

function printSummary(parity, conflicts, usage) {
  if (OPTIONS.json) return;

  console.log('\n' + '═'.repeat(60));
  console.log('  SUMMARY');
  console.log('═'.repeat(60));

  const issues = [];
  const warnings = [];

  if (!parity.inSync) {
    if (parity.missingInDe.length > 0) issues.push(`${parity.missingInDe.length} keys missing in DE`);
    if (parity.missingInEn.length > 0) issues.push(`${parity.missingInEn.length} keys missing in EN`);
  }
  if (conflicts.problematic.length > 0) {
    warnings.push(`${conflicts.problematic.length} problematic structure conflicts`);
  }
  if (usage.missingKeys.length > 0) {
    issues.push(`${usage.missingKeys.length} keys used but not defined`);
  }
  if (usage.unusedKeys.length > 0) {
    warnings.push(`${usage.unusedKeys.length} keys possibly unused`);
  }

  if (issues.length === 0 && warnings.length === 0) {
    console.log('\n  ✅ All translations are healthy!');
  } else {
    if (issues.length > 0) {
      console.log('\n  ❌ Issues:');
      for (const issue of issues) {
        console.log(`     - ${issue}`);
      }
    }
    if (warnings.length > 0) {
      console.log('\n  ⚠️  Warnings:');
      for (const warning of warnings) {
        console.log(`     - ${warning}`);
      }
    }
  }

  if (!OPTIONS.fix && !OPTIONS.fixSync && !parity.inSync) {
    console.log('\n  💡 Run with --fix to add missing keys with TODO markers');
    console.log('  💡 Run with --fix-sync to copy actual values');
  }

  console.log('');
  return issues.length > 0;
}

function printJsonOutput(parity, conflicts, usage) {
  const output = {
    parity: {
      enCount: parity.enCount,
      deCount: parity.deCount,
      inSync: parity.inSync,
      missingInDe: parity.missingInDe,
      missingInEn: parity.missingInEn,
    },
    structureConflicts: {
      validPatterns: conflicts.valid.length,
      problematic: conflicts.problematic,
    },
    usage: {
      usedCount: usage.usedCount,
      definedCount: usage.definedCount,
      missingKeys: usage.missingKeys,
      unusedKeys: usage.unusedKeys,
      unusedByCategory: usage.unusedByCategory,
    },
  };
  console.log(JSON.stringify(output, null, 2));
}

function printHelp() {
  console.log(`
Translation Analysis & Sync Suite

Usage: node tests/check-translations.js [options]

Options:
  --fix          Auto-add missing keys with [TODO] markers
  --fix-sync     Sync keys by copying actual values between languages
  --verbose      Show all keys in each category (not just first 15)
  --unused       Focus on unused keys analysis for cleanup
  --json         Output results as JSON (for scripting)
  --strict       Exit with error code 1 if any issues found (for CI)
  --help, -h     Show this help message

Examples:
  node tests/check-translations.js                    # Basic analysis
  node tests/check-translations.js --verbose          # Show all details
  node tests/check-translations.js --fix              # Auto-fix with TODOs
  node tests/check-translations.js --fix-sync         # Auto-fix by copying
  node tests/check-translations.js --unused --verbose # Cleanup mode
  node tests/check-translations.js --json             # Machine-readable output
  node tests/check-translations.js --strict           # CI mode
`);
}

// ============================================================
// MAIN
// ============================================================

function main() {
  if (OPTIONS.help) {
    printHelp();
    process.exit(0);
  }

  printHeader();

  // Load translations
  const translations = loadTranslations();

  // Check parity
  let parity = checkParity(translations);
  printParityResults(parity);

  // Detect structure conflicts
  const conflicts = detectStructureConflicts(translations);
  printConflictResults(conflicts);

  // Apply fixes if requested
  if ((OPTIONS.fix || OPTIONS.fixSync) && !parity.inSync) {
    const fixResult = fixParity(translations, parity, OPTIONS.fixSync);
    printFixResults(fixResult);
    // Re-check parity after fix
    parity = checkParity(translations);
  }

  // Scan code usage
  const usageMap = scanCodeUsage();
  const usage = analyzeUsage(translations, usageMap);

  printUsageResults(usage);
  printUnusedResults(usage);

  // Output
  if (OPTIONS.json) {
    printJsonOutput(parity, conflicts, usage);
  }

  const hasIssues = printSummary(parity, conflicts, usage);

  if (OPTIONS.strict && hasIssues) {
    process.exit(1);
  }

  process.exit(0);
}

main();

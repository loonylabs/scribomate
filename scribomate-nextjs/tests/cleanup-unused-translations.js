#!/usr/bin/env node
/**
 * Cleanup Unused Translations
 *
 * Removes translation keys that are not used in the codebase.
 * Creates backups before making changes.
 *
 * Usage:
 *   node tests/cleanup-unused-translations.js [options]
 *
 * Options:
 *   --dry-run      Show what would be deleted without making changes
 *   --keep-risky   Keep keys that might be dynamically used
 *   --category=X   Only clean specific category (e.g., --category=aiAssistant)
 *   --force        Skip confirmation prompt
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

// ============================================================
// CONFIGURATION
// ============================================================

const CONFIG = {
  localesDir: path.join(__dirname, '../public/locales'),
  srcDir: path.join(__dirname, '../src'),
  backupDir: path.join(__dirname, '../public/locales/.backup'),
  languages: ['en', 'de'],
  translationFile: 'common.json',
  skipDirs: ['node_modules', '.next', 'tests', '.git', 'dist'],
  scanExtensions: ['.ts', '.tsx', '.js', '.jsx'],
  usagePatterns: [
    /\bt\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*\)/g,
    /\bt\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*,/g,
    /rawT\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*\)/g,
    /rawT\(\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]\s*,/g,
    /i18nKey\s*=\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    /i18nKey\s*:\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    /(?:label|description|title)Key\s*:\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
    /<Trans[^>]+i18nKey\s*=\s*['"]([a-zA-Z][a-zA-Z0-9_.-]+)['"]/g,
  ],
  // Keys known to be dynamically used (won't be deleted even if not found)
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
  // Additional risky patterns (partial matches in code suggest dynamic usage)
  // Note: .field. keys are now detected via i18nKey: pattern, so only truly dynamic ones remain
  riskyPatterns: [
    // Categories that might be accessed dynamically
    'aiAssistant.categories.',
    'critiqueCategory.',
    // Step/phase related (might be dynamic)
    '.steps.',
    '.phases.',
  ],
};

// ============================================================
// ARGUMENT PARSING
// ============================================================

const args = process.argv.slice(2);
const OPTIONS = {
  dryRun: args.includes('--dry-run'),
  keepRisky: args.includes('--keep-risky'),
  force: args.includes('--force'),
  category: args.find(a => a.startsWith('--category='))?.split('=')[1] || null,
};

// ============================================================
// UTILITIES
// ============================================================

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

function deleteNestedKey(obj, keyPath) {
  const parts = keyPath.split('.');
  let current = obj;
  const stack = [{ obj: current, key: parts[0] }];

  // Navigate to parent
  for (let i = 0; i < parts.length - 1; i++) {
    if (!current[parts[i]]) return false;
    current = current[parts[i]];
    if (i < parts.length - 2) {
      stack.push({ obj: current, key: parts[i + 1] });
    }
  }

  // Delete the key
  const lastKey = parts[parts.length - 1];
  if (current[lastKey] === undefined) return false;
  delete current[lastKey];

  // Clean up empty parent objects
  for (let i = stack.length - 1; i >= 0; i--) {
    const { obj: parentObj, key } = stack[i];
    if (parentObj[key] && typeof parentObj[key] === 'object' && Object.keys(parentObj[key]).length === 0) {
      delete parentObj[key];
    }
  }

  return true;
}

function isDynamicKey(key) {
  return CONFIG.dynamicKeyPrefixes.some(prefix => key.startsWith(prefix));
}

function isRiskyKey(key) {
  return CONFIG.riskyPatterns.some(pattern => key.includes(pattern));
}

// ============================================================
// ANALYSIS
// ============================================================

function loadTranslations() {
  const translations = {};
  for (const lang of CONFIG.languages) {
    const filePath = path.join(CONFIG.localesDir, lang, CONFIG.translationFile);
    translations[lang] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  return translations;
}

function scanCodeUsage() {
  const usedKeys = new Set();

  function scanFile(filePath) {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const pattern of CONFIG.usagePatterns) {
      const regex = new RegExp(pattern.source, pattern.flags);
      let match;
      while ((match = regex.exec(content)) !== null) {
        usedKeys.add(match[1]);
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
  return usedKeys;
}

function findUnusedKeys(translations, usedKeys) {
  const definedKeys = new Set(getKeys(translations.en));
  const unusedKeys = [];

  for (const key of definedKeys) {
    // Skip if used directly
    if (usedKeys.has(key)) continue;

    // Skip if parent is used (dynamic access)
    let parentUsed = false;
    for (const usedKey of usedKeys) {
      if (key.startsWith(usedKey + '.')) {
        parentUsed = true;
        break;
      }
    }
    if (parentUsed) continue;

    // Skip dynamic keys
    if (isDynamicKey(key)) continue;

    // Categorize
    const isRisky = isRiskyKey(key);
    const category = key.split('.')[0];

    unusedKeys.push({ key, category, isRisky });
  }

  return unusedKeys;
}

// ============================================================
// CLEANUP
// ============================================================

function createBackup(translations) {
  if (!fs.existsSync(CONFIG.backupDir)) {
    fs.mkdirSync(CONFIG.backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const lang of CONFIG.languages) {
    const backupPath = path.join(CONFIG.backupDir, `${lang}-common-${timestamp}.json`);
    fs.writeFileSync(backupPath, JSON.stringify(translations[lang], null, 2) + '\n');
  }

  console.log(`\n📦 Backup created in ${CONFIG.backupDir}`);
  return timestamp;
}

function removeKeys(translations, keysToRemove) {
  let removed = 0;

  for (const { key } of keysToRemove) {
    for (const lang of CONFIG.languages) {
      if (deleteNestedKey(translations[lang], key)) {
        removed++;
      }
    }
  }

  return removed / CONFIG.languages.length; // Return count per language
}

function saveTranslations(translations) {
  for (const lang of CONFIG.languages) {
    const filePath = path.join(CONFIG.localesDir, lang, CONFIG.translationFile);
    fs.writeFileSync(filePath, JSON.stringify(translations[lang], null, 2) + '\n');
  }
}

// ============================================================
// MAIN
// ============================================================

async function main() {
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║           Cleanup Unused Translations                      ║');
  console.log('╚════════════════════════════════════════════════════════════╝');

  if (OPTIONS.dryRun) console.log('\n🔍 DRY RUN MODE - No changes will be made');
  if (OPTIONS.keepRisky) console.log('🛡️  KEEP RISKY - Potentially dynamic keys will be kept');
  if (OPTIONS.category) console.log(`📁 CATEGORY FILTER: ${OPTIONS.category}`);

  // Load and analyze
  console.log('\n📂 Loading translations...');
  const translations = loadTranslations();

  console.log('🔍 Scanning code usage...');
  const usedKeys = scanCodeUsage();

  console.log('📊 Analyzing unused keys...');
  let unusedKeys = findUnusedKeys(translations, usedKeys);

  // Apply filters
  if (OPTIONS.keepRisky) {
    unusedKeys = unusedKeys.filter(k => !k.isRisky);
  }

  if (OPTIONS.category) {
    unusedKeys = unusedKeys.filter(k => k.category === OPTIONS.category);
  }

  // Group by category for display
  const byCategory = {};
  for (const { key, category, isRisky } of unusedKeys) {
    if (!byCategory[category]) {
      byCategory[category] = { safe: [], risky: [] };
    }
    if (isRisky) {
      byCategory[category].risky.push(key);
    } else {
      byCategory[category].safe.push(key);
    }
  }

  // Display summary
  console.log('\n' + '═'.repeat(60));
  console.log('  UNUSED KEYS SUMMARY');
  console.log('═'.repeat(60));

  let totalSafe = 0;
  let totalRisky = 0;

  for (const cat of Object.keys(byCategory).sort()) {
    const { safe, risky } = byCategory[cat];
    totalSafe += safe.length;
    totalRisky += risky.length;

    console.log(`\n📁 ${cat}:`);
    if (safe.length > 0) {
      console.log(`   ✅ Safe to delete: ${safe.length}`);
      for (const key of safe.slice(0, 5)) {
        console.log(`      - ${key}`);
      }
      if (safe.length > 5) console.log(`      ... and ${safe.length - 5} more`);
    }
    if (risky.length > 0 && !OPTIONS.keepRisky) {
      console.log(`   ⚠️  Risky (might be dynamic): ${risky.length}`);
      for (const key of risky.slice(0, 3)) {
        console.log(`      - ${key}`);
      }
      if (risky.length > 3) console.log(`      ... and ${risky.length - 3} more`);
    }
  }

  console.log('\n' + '═'.repeat(60));
  console.log(`  TOTAL: ${totalSafe} safe + ${totalRisky} risky = ${totalSafe + totalRisky} keys`);
  console.log('═'.repeat(60));

  if (unusedKeys.length === 0) {
    console.log('\n✅ No unused keys to remove!');
    return;
  }

  // Confirm deletion
  if (!OPTIONS.force && !OPTIONS.dryRun) {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const answer = await new Promise(resolve => {
      rl.question(`\n❓ Delete ${unusedKeys.length} keys from both EN and DE? (y/N) `, resolve);
    });
    rl.close();

    if (answer.toLowerCase() !== 'y') {
      console.log('\n❌ Aborted.');
      return;
    }
  }

  if (OPTIONS.dryRun) {
    console.log('\n🔍 Dry run complete. Use without --dry-run to apply changes.');
    return;
  }

  // Create backup and remove keys
  console.log('\n📦 Creating backup...');
  createBackup(translations);

  console.log('🗑️  Removing unused keys...');
  const removed = removeKeys(translations, unusedKeys);

  console.log('💾 Saving translations...');
  saveTranslations(translations);

  console.log(`\n✅ Removed ${removed} keys from each language file`);
  console.log('💡 Run check-translations.js to verify');
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});

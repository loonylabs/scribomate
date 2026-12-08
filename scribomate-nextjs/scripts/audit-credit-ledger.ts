/**
 * Every change to the credit balance must leave a trace in the ledger.
 *
 * The ledger is what a refund is computed from and what a dispute is settled
 * with. A function that moves `bill_quota_balances.credits` without writing
 * `bill_credit_ledger` makes the balance and its own history disagree — and it
 * does so silently, which is how such a gap survives for months.
 *
 * The list of functions is read from pg_proc rather than maintained here: a
 * hand-kept list of "what needs checking" is exactly the shape that has failed
 * twice in this codebase (PURCHASE_COLUMNS, REQUIRED_PARAGRAPHS). A new RPC is
 * therefore checked the day it is created, without anyone remembering to add it.
 *
 *   npm run audit:credits:ledger
 *
 * Exits non-zero when an unexpected function writes the balance without the
 * ledger. Known and accepted exceptions live in ACCEPTED below, each with the
 * reason it is acceptable.
 */

import { execFileSync } from 'node:child_process';

const DB_CONTAINER = 'supabase_db_scribomate-backend';

/**
 * Functions allowed to move the balance without a ledger row.
 *
 * Only two reasons qualify: the credits are free (never refundable, so nothing
 * to prove), or the function is unreachable from application code. The second
 * kind should be dropped rather than tolerated — it is listed so the audit
 * stays quiet, not because it is healthy.
 */
const ACCEPTED: Record<string, string> = {
  handle_new_profile:
    'Gratis-Startguthaben beim Signup. Nie erstattbar (AGB § 13), daher kein Nachweisbedarf.',
  decrement_user_credits:
    'Tot — kein Aufrufer außerhalb der generierten Typen. Kandidat zum Löschen.',
  increment_user_credits:
    'Tot — kein Aufrufer außerhalb der generierten Typen. Kandidat zum Löschen.',
  upgrade_user_tier_atomic:
    'Tot — kein Aufrufer außerhalb der generierten Typen. Kandidat zum Löschen.',
};

interface Row {
  name: string;
  writesBalance: boolean;
  writesLedger: boolean;
}

function queryFunctions(): Row[] {
  const sql = `
    SELECT p.proname,
           (p.prosrc ~* 'bill_quota_balances[^;]*set[^;]*[^_]credits\\s*=')::text,
           (p.prosrc ~* 'insert into[^;]*bill_credit_ledger')::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosrc ~* 'bill_quota_balances'
    ORDER BY p.proname;
  `;

  const out = execFileSync(
    'docker',
    ['exec', '-i', DB_CONTAINER, 'psql', '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-F', '|', '-c', sql],
    { encoding: 'utf8' }
  );

  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, balance, ledger] = line.split('|');
      return { name, writesBalance: balance === 'true', writesLedger: ledger === 'true' };
    });
}

function main(): void {
  let rows: Row[];
  try {
    rows = queryFunctions();
  } catch (error) {
    console.error('Could not reach the local database. Is `npx supabase start` running?');
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(2);
  }

  const balanceWriters = rows.filter((r) => r.writesBalance);
  const offenders = balanceWriters.filter((r) => !r.writesLedger && !(r.name in ACCEPTED));
  const tolerated = balanceWriters.filter((r) => !r.writesLedger && r.name in ACCEPTED);
  const clean = balanceWriters.filter((r) => r.writesLedger);

  console.log(`Funktionen, die bill_quota_balances.credits schreiben: ${balanceWriters.length}\n`);

  for (const r of clean) console.log(`  OK        ${r.name} — schreibt den Ledger`);
  for (const r of tolerated) console.log(`  geduldet  ${r.name} — ${ACCEPTED[r.name]}`);
  for (const r of offenders) console.log(`  FEHLER    ${r.name} — ändert den Saldo ohne Ledger-Zeile`);

  // A stale exception is its own kind of rot: it claims a function is dead or
  // harmless long after that stopped being true.
  const stale = Object.keys(ACCEPTED).filter((name) => !balanceWriters.some((r) => r.name === name));
  if (stale.length) {
    console.log(`\nHinweis: ${stale.length} Ausnahme(n) treffen auf nichts mehr zu und können raus:`);
    for (const name of stale) console.log(`  ${name}`);
  }

  if (offenders.length) {
    console.log(
      `\n${offenders.length} Funktion(en) ändern das Guthaben ohne Nachweis. Entweder eine ` +
        `Ledger-Zeile schreiben oder in ACCEPTED begründen — Erstattungen werden aus dem Ledger berechnet.`
    );
    process.exit(1);
  }

  console.log('\nJede aktive Saldo-Änderung ist im Ledger nachvollziehbar.');
}

main();

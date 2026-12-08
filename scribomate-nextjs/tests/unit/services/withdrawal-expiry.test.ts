/**
 * When the withdrawal right for a package is spent.
 *
 * The consent the customer ticks ends the right with the first use of the
 * credits — per package. Credits are one pool, so which package was touched
 * has to be worked out: a purchase is untouched while consumption since it
 * stays within the balance it found waiting (its cushion). That is the mirror
 * of the attribution used for leftover refunds — if the remainder belongs to
 * the newest orders, what was spent came off the oldest.
 *
 * Two earlier designs died here and both are guarded below:
 *   - "the balance ever fell below credits_purchased" — a later purchase
 *     inflates the balance and an obviously spent package reads as untouched
 *   - an unfloored cushion — buying while overdrawn (a supported state, and the
 *     usual reason to buy) marked a package as used before a credit was spent
 *
 * Every case here is money: a wrong "expired" refuses a statutory claim, a
 * wrong "still valid" pays for a service already delivered.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/supabase/admin', () => ({ getAdminClient: vi.fn(() => supabaseStub) }));
vi.mock('@/lib/logging', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const USER = 'user-1';

interface LedgerRow {
  id: number;
  user_id: string | null;
  ledger_type: string;
  amount_change: number;
  balance_before: number;
  created_at: string;
}

interface PurchaseRow {
  id: string;
  user_id: string | null;
  ledger_id: number | null;
  credits_purchased: number;
  paid_total_cents: number | null;
  paid_currency: string;
  ls_order_number: number | null;
  is_test_mode: boolean;
  payment_status: string;
  refunded_total_cents: number;
  first_use_at: string | null;
  created_at: string;
}

let ledger: LedgerRow[];
let purchases: PurchaseRow[];

/**
 * Applies eq/gt filters for real — the rule under test lives in *which* rows
 * the service asks for, so a stub that ignores filters would pass regardless.
 */
function tableDouble(rows: () => Record<string, unknown>[]) {
  const filters: Array<(r: Record<string, unknown>) => boolean> = [];
  const api: Record<string, unknown> = {
    select: () => api,
    order: () => api,
    limit: () => api,
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return api;
    },
    gt: (col: string, val: unknown) => {
      filters.push((r) => String(r[col]) > String(val));
      return api;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((r) => vals.includes(r[col]));
      return api;
    },
    maybeSingle: async () => ({ data: matching()[0] ?? null, error: null }),
    single: async () => ({ data: matching()[0] ?? null, error: null }),
    then: (resolve: (v: unknown) => unknown) => resolve({ data: matching(), error: null }),
  };
  const matching = () => rows().filter((r) => filters.every((f) => f(r)));
  return api;
}

const supabaseStub = {
  from(table: string) {
    if (table === 'bill_credit_ledger') {
      return tableDouble(() => ledger as unknown as Record<string, unknown>[]);
    }
    if (table === 'bill_credit_purchases') {
      return tableDouble(() => purchases as unknown as Record<string, unknown>[]);
    }
    if (table === 'bill_refund_requests') return tableDouble(() => []);
    if (table === 'bill_quota_balances') {
      return tableDouble(() => [{ credits: 0 }]);
    }
    throw new Error(`unexpected table ${table}`);
  },
};

const { refundService } = await import('@/lib/services/billing/refund.service');

let nextLedgerId = 1;
const at = (minutes: number) => new Date(Date.UTC(2026, 7, 2, 10, minutes)).toISOString();

/** Books a purchase: ledger row plus the purchase pointing at it. */
function buy(opts: {
  id: string;
  credits: number;
  cents?: number | null;
  minute: number;
  balanceBefore: number;
  testMode?: boolean;
  status?: string;
}): PurchaseRow {
  const ledgerId = nextLedgerId++;
  ledger.push({
    id: ledgerId,
    user_id: USER,
    ledger_type: 'purchase',
    amount_change: opts.credits,
    balance_before: opts.balanceBefore,
    created_at: at(opts.minute),
  });
  const purchase: PurchaseRow = {
    id: opts.id,
    user_id: USER,
    ledger_id: ledgerId,
    credits_purchased: opts.credits,
    paid_total_cents: opts.cents === undefined ? 999 : opts.cents,
    paid_currency: 'EUR',
    ls_order_number: 1000 + ledgerId,
    is_test_mode: opts.testMode ?? false,
    payment_status: opts.status ?? 'completed',
    refunded_total_cents: 0,
    first_use_at: null,
    created_at: at(opts.minute),
  };
  purchases.push(purchase);
  return purchase;
}

function spend(credits: number, minute: number, balanceBefore = 0): void {
  ledger.push({
    id: nextLedgerId++,
    user_id: USER,
    ledger_type: 'deduction',
    amount_change: -credits,
    balance_before: balanceBefore,
    created_at: at(minute),
  });
}

function revoke(credits: number, minute: number): void {
  ledger.push({
    id: nextLedgerId++,
    user_id: USER,
    ledger_type: 'refund',
    amount_change: -credits,
    balance_before: 0,
    created_at: at(minute),
  });
}

const expired = async (id: string) =>
  (await refundService.calculateWithdrawalRefund(id, USER)).rejectionReason === 'withdrawal_right_expired';

beforeEach(() => {
  ledger = [];
  purchases = [];
  nextLedgerId = 1;
});

describe('Widerrufsrecht — ein einzelnes Paket', () => {
  it('1 · bleibt bestehen, solange nichts verbraucht wurde', async () => {
    buy({ id: 'A', credits: 250_000, minute: 0, balanceBefore: 0 });
    expect(await expired('A')).toBe(false);
  });

  it('2 · erlischt beim ersten eingesetzten Credit', async () => {
    buy({ id: 'A', credits: 250_000, minute: 0, balanceBefore: 0 });
    spend(1, 5);
    expect(await expired('A')).toBe(true);
  });

  it('3 · zahlt den vollen Preis, solange es besteht', async () => {
    buy({ id: 'A', credits: 250_000, minute: 0, balanceBefore: 0 });
    const result = await refundService.calculateWithdrawalRefund('A', USER);
    expect(result.refundableCents).toBe(999);
  });
});

describe('Widerrufsrecht — mehrere Pakete', () => {
  it('4 · Verbrauch aus dem Altbestand lässt das neue Paket unberührt', async () => {
    buy({ id: 'B', credits: 250_000, minute: 10, balanceBefore: 100_000 });
    spend(80_000, 15);
    expect(await expired('B')).toBe(false);
  });

  it('5 · sobald der Altbestand aufgebraucht ist, greift der Verbrauch das neue an', async () => {
    buy({ id: 'B', credits: 250_000, minute: 10, balanceBefore: 100_000 });
    spend(80_000, 15);
    spend(30_000, 20);
    expect(await expired('B')).toBe(true);
  });

  it('6 · genau der Altbestand, auf den Credit — noch unberührt', async () => {
    buy({ id: 'B', credits: 250_000, minute: 10, balanceBefore: 100_000 });
    spend(100_000, 15);
    expect(await expired('B')).toBe(false);
  });

  it('7 · ein späterer Kauf rettet ein längst angebrochenes Paket nicht', async () => {
    // The case that killed the first design: the second purchase lifts the
    // balance above A's package size, although A was touched long ago.
    buy({ id: 'A', credits: 250_000, minute: 0, balanceBefore: 0 });
    spend(100_000, 5);
    buy({ id: 'B', credits: 250_000, minute: 10, balanceBefore: 150_000 });
    expect(await expired('A')).toBe(true);
    expect(await expired('B')).toBe(false);
  });

  it('8 · das mittlere von drei Paketen wird korrekt beurteilt', async () => {
    buy({ id: 'A', credits: 100_000, minute: 0, balanceBefore: 0 });
    buy({ id: 'B', credits: 100_000, minute: 10, balanceBefore: 100_000 });
    buy({ id: 'C', credits: 100_000, minute: 20, balanceBefore: 200_000 });
    spend(150_000, 25);
    expect(await expired('A')).toBe(true);
    expect(await expired('B')).toBe(true);
    expect(await expired('C')).toBe(false);
  });
});

describe('Widerrufsrecht — Gratisguthaben und Sonderfälle', () => {
  it('9 · Gratisguthaben gilt als zuerst verbraucht', async () => {
    buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: 50_000 });
    spend(40_000, 15);
    expect(await expired('A')).toBe(false);
  });

  it('10 · Kauf bei negativem Saldo ohne Verbrauch bleibt unberührt', async () => {
    // The case that killed the second design: a negative cushion turned zero
    // consumption straight into a partly used package.
    buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: -5_000 });
    expect(await expired('A')).toBe(false);
  });

  it('11 · Kauf bei negativem Saldo, danach Verbrauch — erloschen', async () => {
    buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: -5_000 });
    spend(1, 15);
    expect(await expired('A')).toBe(true);
  });

  it('12 · Verbrauch VOR dem Kauf zählt nicht', async () => {
    spend(500_000, 0);
    buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: 0 });
    expect(await expired('A')).toBe(false);
  });

  it('13 · eine Erstattung ist kein Einsatz', async () => {
    buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: 0 });
    revoke(250_000, 15);
    expect(await expired('A')).toBe(false);
  });

  it('14 · ohne Ledger-Bezug wird zugunsten des Kunden entschieden', async () => {
    const p = buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: 0 });
    p.ledger_id = null;
    spend(250_000, 15);
    expect(await expired('A')).toBe(false);
  });

  it('15 · ein gesetztes first_use_at schlägt die Herleitung', async () => {
    const p = buy({ id: 'A', credits: 250_000, minute: 10, balanceBefore: 999_999 });
    p.first_use_at = at(20);
    expect(await expired('A')).toBe(true);
  });
});

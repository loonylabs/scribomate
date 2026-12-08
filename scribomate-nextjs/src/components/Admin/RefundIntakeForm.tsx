'use client';

/**
 * Filing a withdrawal that arrived by email.
 *
 * Withdrawals reach us as messages, not as clicks, so someone has to enter
 * them. Two things here are not cosmetic:
 *
 * 1. **The date of receipt is a free field.** The statutory fourteen days run
 *    from when the declaration arrived, not from when an operator got around to
 *    typing it in. Defaulting it to "now" would quietly extend every deadline.
 * 2. **The order is picked from the account, not typed.** A withdrawal names one
 *    order and the refund is derived from it; a mistyped id would either fail or,
 *    worse, refund the wrong purchase.
 *
 * The amount is never entered — it comes from the purchase history server-side.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, Loader2, FilePlus2 } from 'lucide-react';
import { Button } from '@/components/design-system';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';
import { cn } from '@/lib/utils';

const CONTEXT = 'RefundIntakeForm';

interface UserHit {
  id: string;
  email: string;
  display_name: string | null;
  /** Shown in the list — see the note on duplicates below. */
  created_at: string;
}

interface AdminPurchase {
  id: string;
  lsOrderNumber: number | null;
  packageId: string;
  creditsPurchased: number;
  paidTotalCents: number | null;
  currency: string;
  refundedTotalCents: number;
  isTestMode: boolean;
  createdAt: string;
}

interface FileResult {
  created: boolean;
  reason?: string;
  refundableCents: number;
  currency: string;
}

/** Why nothing was filed, in the words an operator needs. */
const SKIP_REASONS: Record<string, string> = {
  already_open: 'Für dieses Konto ist bereits ein Antrag offen.',
  nothing_refundable: 'Nichts zu erstatten — kein bezahltes Guthaben vorhanden.',
  already_refunded: 'Diese Bestellung wurde bereits erstattet.',
};

function formatMoney(cents: number, currency: string) {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
}

/** `datetime-local` wants `YYYY-MM-DDTHH:mm` in local time, not an ISO string. */
function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface RefundIntakeFormProps {
  /** Called after a request was actually filed, so the queue can reload. */
  onFiled: () => void;
}

export const RefundIntakeForm: React.FC<RefundIntakeFormProps> = ({ onFiled }) => {
  const toast = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<UserHit[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showHits, setShowHits] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserHit | null>(null);

  const [purchases, setPurchases] = useState<AdminPurchase[]>([]);
  const [isLoadingPurchases, setIsLoadingPurchases] = useState(false);
  const [purchaseId, setPurchaseId] = useState('');

  const [receivedAt, setReceivedAt] = useState(() => toLocalInputValue(new Date()));
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const searchTimeout = useRef<NodeJS.Timeout | null>(null);

  // Partners are users too — the default filter of the search endpoint hides
  // them, which would make a partner's withdrawal impossible to file.
  useEffect(() => {
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (query.trim().length < 2 || selectedUser) {
      setHits([]);
      setShowHits(false);
      return;
    }

    searchTimeout.current = setTimeout(async () => {
      try {
        setIsSearching(true);
        const response = await apiClient.get<{ data: UserHit[] }>(
          `/api/admin/users/search?q=${encodeURIComponent(query.trim())}&includePartners=true`
        );
        setHits(response.data ?? []);
        setShowHits(true);
      } catch (error) {
        logger.error('User search failed', { context: CONTEXT, error: String(error) });
        setHits([]);
      } finally {
        setIsSearching(false);
      }
    }, 300);

    return () => {
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
    };
  }, [query, selectedUser]);

  const pickUser = useCallback(
    async (user: UserHit) => {
      setSelectedUser(user);
      setShowHits(false);
      setQuery(user.email);
      setPurchaseId('');

      try {
        setIsLoadingPurchases(true);
        const response = await apiClient.get<{ purchases: AdminPurchase[] }>(
          `/api/admin/users/${user.id}/purchases`
        );
        setPurchases(response.purchases ?? []);
      } catch (error) {
        logger.error('Failed to load purchases', { context: CONTEXT, error: String(error) });
        toast.error('Bestellungen konnten nicht geladen werden');
        setPurchases([]);
      } finally {
        setIsLoadingPurchases(false);
      }
    },
    [toast]
  );

  const reset = useCallback(() => {
    setQuery('');
    setHits([]);
    setSelectedUser(null);
    setPurchases([]);
    setPurchaseId('');
    setNotes('');
    setReceivedAt(toLocalInputValue(new Date()));
  }, []);

  const submit = async () => {
    if (!selectedUser || !purchaseId) return;

    try {
      setIsSubmitting(true);
      const result = await apiClient.post<FileResult>('/api/admin/refund-requests', {
        userId: selectedUser.id,
        reason: 'withdrawal',
        purchaseId,
        receivedAt: new Date(receivedAt).toISOString(),
        notes: notes.trim() || undefined,
      });

      if (result.created) {
        toast.success(
          `Widerruf erfasst — ${formatMoney(result.refundableCents, result.currency)} zu erstatten`
        );
        reset();
        setIsOpen(false);
        onFiled();
      } else {
        // Not an error: the server declined for a reason the operator needs to
        // read, not a failure to retry.
        toast.error(SKIP_REASONS[result.reason ?? ''] ?? 'Es wurde nichts angelegt.');
      }
    } catch (error) {
      logger.error('Failed to file withdrawal', { context: CONTEXT, error: String(error) });
      toast.error('Erfassung fehlgeschlagen');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) {
    return (
      <Button variant="cta" size="sm" onClick={() => setIsOpen(true)}>
        <FilePlus2 className="w-4 h-4" />
        Widerruf erfassen
      </Button>
    );
  }

  return (
    <div className="bg-panel border border-border rounded-xl p-5 mb-6">
      <div className="flex items-start justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">Widerruf erfassen</h2>
          <p className="text-sm text-text-secondary">
            Für Erklärungen, die per E-Mail eingegangen sind. Der Betrag wird aus der
            Kaufhistorie berechnet, nicht eingetragen.
          </p>
        </div>
        <button
          onClick={() => {
            reset();
            setIsOpen(false);
          }}
          className="p-1 rounded hover:bg-highlight-hover text-text-muted"
          aria-label="Schließen"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="space-y-4">
        <div className="relative">
          <label className="block text-sm text-text-secondary mb-1">Konto</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (selectedUser) {
                  setSelectedUser(null);
                  setPurchases([]);
                  setPurchaseId('');
                }
              }}
              placeholder="E-Mail oder Name — mindestens zwei Zeichen"
              className="w-full pl-9 pr-9 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm"
            />
            {isSearching && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-text-muted" />
            )}
          </div>

          {showHits && hits.length > 0 && (
            <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-panel border border-border rounded-lg shadow-lg">
              {/*
                The registration date is shown because two accounts can carry
                the same address — a deleted account frees its email for
                re-registration, and a restored database can leave a profile
                behind whose auth user is gone. Address and name alone would
                make those indistinguishable, and picking the wrong one sends
                someone else's money back.
              */}
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    onClick={() => pickUser(hit)}
                    className="w-full text-left px-3 py-2 hover:bg-highlight-hover text-sm"
                  >
                    <span className="text-text-primary">{hit.email}</span>
                    {hit.display_name && (
                      <span className="text-text-muted ml-2">{hit.display_name}</span>
                    )}
                    <span className="block text-xs text-text-muted">
                      registriert {new Date(hit.created_at).toLocaleDateString('de-DE')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {showHits && !isSearching && hits.length === 0 && (
            <p className="mt-1 text-sm text-text-muted">Kein Konto gefunden</p>
          )}
        </div>

        {selectedUser && (
          <div>
            <label className="block text-sm text-text-secondary mb-1">
              Bestellung, auf die sich der Widerruf bezieht
            </label>
            {isLoadingPurchases ? (
              <p className="text-sm text-text-muted flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Bestellungen werden geladen …
              </p>
            ) : purchases.length === 0 ? (
              <p className="text-sm text-text-muted">
                Dieses Konto hat keine abgeschlossene Bestellung — ein Widerruf ist hier nicht
                möglich.
              </p>
            ) : (
              <div className="space-y-2">
                {purchases.map((purchase) => {
                  const paid = purchase.paidTotalCents ?? 0;
                  const fullyRefunded = paid > 0 && purchase.refundedTotalCents >= paid;
                  // A test-mode order took no real money, so there is nothing to
                  // give back — `carriedMoney` in refund.service.ts excludes it.
                  // Offering it for selection led straight into an unexplained
                  // "nothing refundable", which on a dev database (where every
                  // order is test mode) is the only outcome there is.
                  const notRefundable = purchase.isTestMode || fullyRefunded;

                  return (
                    <label
                      key={purchase.id}
                      className={cn(
                        'flex items-start gap-3 p-3 rounded-lg border',
                        notRefundable
                          ? 'opacity-60 cursor-not-allowed border-border'
                          : purchaseId === purchase.id
                            ? 'border-primary bg-highlight-hover cursor-pointer'
                            : 'border-border hover:bg-highlight-hover cursor-pointer'
                      )}
                    >
                      <input
                        type="radio"
                        name="purchase"
                        value={purchase.id}
                        checked={purchaseId === purchase.id}
                        onChange={() => setPurchaseId(purchase.id)}
                        disabled={notRefundable}
                        className="mt-1"
                      />
                      <span className="text-sm">
                        <span className="font-medium text-text-primary">
                          #{purchase.lsOrderNumber ?? '—'}
                        </span>
                        <span className="text-text-secondary ml-2">
                          {formatMoney(paid, purchase.currency)}
                        </span>
                        <span className="text-text-muted ml-2">
                          {new Date(purchase.createdAt).toLocaleDateString('de-DE')}
                        </span>
                        {purchase.isTestMode && (
                          <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-yellow-500/10 text-yellow-600 dark:text-yellow-400">
                            Testkauf
                          </span>
                        )}
                        {purchase.refundedTotalCents > 0 && (
                          <span className="block text-text-muted mt-0.5">
                            bereits{' '}
                            {formatMoney(purchase.refundedTotalCents, purchase.currency)} erstattet
                          </span>
                        )}
                        {/* Says why it cannot be picked, instead of letting the
                            operator find out from a failed submission. */}
                        {purchase.isTestMode ? (
                          <span className="block text-text-muted mt-0.5">
                            Nicht erstattbar — bei einem Testkauf ist kein Geld geflossen.
                          </span>
                        ) : fullyRefunded ? (
                          <span className="block text-text-muted mt-0.5">
                            Nicht erstattbar — bereits vollständig erstattet.
                          </span>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {selectedUser && purchases.length > 0 && (
          <>
            <div>
              <label className="block text-sm text-text-secondary mb-1">
                Eingang der Erklärung
              </label>
              <input
                type="datetime-local"
                value={receivedAt}
                onChange={(e) => setReceivedAt(e.target.value)}
                className="px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm"
              />
              <p className="text-xs text-text-muted mt-1">
                Die 14-Tage-Frist läuft ab diesem Zeitpunkt — nicht ab der Erfassung. Bei einer
                E-Mail ist das ihr Empfangsdatum.
              </p>
            </div>

            <div>
              <label className="block text-sm text-text-secondary mb-1">Notiz (optional)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={2000}
                placeholder="z.B. Wortlaut oder Fundstelle der Erklärung"
                className="w-full px-3 py-2 border border-border rounded-lg bg-surface text-text-primary text-sm"
              />
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-border">
              <Button
                variant="cta"
                size="sm"
                onClick={submit}
                disabled={!purchaseId || isSubmitting}
                isLoading={isSubmitting}
              >
                Widerruf anlegen
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  reset();
                  setIsOpen(false);
                }}
                disabled={isSubmitting}
              >
                Abbrechen
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

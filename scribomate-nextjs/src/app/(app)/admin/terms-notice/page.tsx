'use client';

/**
 * Serving notice that the terms changed, and ending the contracts that run out.
 *
 * This screen exists so that two irreversible collective actions stop being
 * hand-written API calls. Both are deliberately awkward:
 *
 * - **Sending the notice** mails everyone who has not accepted and writes a
 *   deadline into their account. It cannot be recalled and it decides the end
 *   date of every affected contract, so it asks for the word to be typed out.
 * - **Ending the contracts** files a refund request for everyone whose period
 *   has run out. It is idempotent — an open request blocks a duplicate — but it
 *   still touches money, so it gets the same treatment.
 *
 * Every action has a dry run, and the dry run is what the buttons offer first.
 */

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Loader2,
  Mail,
  AlertTriangle,
  FlaskConical,
  Gavel,
  ArrowRight,
} from 'lucide-react';
import { ScreenLayout } from '@/components/layout/ScreenLayout';
import { AdminGuard } from '@/components/shared';
import { Button } from '@/components/design-system';
import { ConfirmedAction } from '@/components/Admin/ConfirmedAction';
import { apiClient } from '@/lib/services/api.client';
import { useToast } from '@/lib/hooks/useToast';
import { logger } from '@/lib/logging';

const CONTEXT = 'AdminTermsNotice';

interface NoticeOverview {
  noticeDays: number;
  pendingAcceptance: number;
  awaitingFirstNotice: number;
  alreadyNotified: number;
  dueForTermination: number;
  wouldEndOn: string;
}

interface NoticeRunResult {
  candidates: number;
  sent: number;
  failed: number;
  skipped: number;
  effectiveAt: string;
  failures: Array<{ userId: string; reason: string }>;
}

interface TerminateResult {
  dryRun?: boolean;
  due: number;
  users?: Array<{ userId: string; email: string }>;
  refundsFiled?: number;
  nothingOwed?: number;
  failures?: Array<{ userId: string; reason: string }>;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { day: '2-digit', month: 'long', year: 'numeric' });

const Stat: React.FC<{ label: string; value: React.ReactNode; hint?: string }> = ({
  label,
  value,
  hint,
}) => (
  <div className="bg-panel border border-border rounded-xl p-4">
    <p className="text-sm text-text-secondary">{label}</p>
    <p className="text-2xl font-semibold text-text-primary mt-1">{value}</p>
    {hint && <p className="text-xs text-text-muted mt-1">{hint}</p>}
  </div>
);

function TermsNoticeContent() {
  const toast = useToast();

  const [overview, setOverview] = useState<NoticeOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [noticePreview, setNoticePreview] = useState<NoticeRunResult | null>(null);
  const [terminatePreview, setTerminatePreview] = useState<TerminateResult | null>(null);

  const load = useCallback(async () => {
    try {
      setIsLoading(true);
      setOverview(await apiClient.get<NoticeOverview>('/api/admin/terms-notice'));
    } catch (error) {
      logger.error('Failed to load terms notice overview', {
        context: CONTEXT,
        error: String(error),
      });
      toast.error('Übersicht konnte nicht geladen werden');
    } finally {
      setIsLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const runNotice = async (options: { dryRun?: boolean; reminder?: boolean }, key: string) => {
    try {
      setBusy(key);
      const result = await apiClient.post<NoticeRunResult>('/api/admin/terms-notice', options);

      if (options.dryRun) {
        setNoticePreview(result);
        toast.success(`Trockenlauf: ${result.candidates - result.skipped} würden benachrichtigt`);
      } else {
        setNoticePreview(null);
        toast.success(`${result.sent} benachrichtigt, ${result.failed} fehlgeschlagen`);
        if (result.failed > 0) {
          toast.error(
            `${result.failed} Zustellungen sind gescheitert — bei diesen Konten hat die Frist nicht begonnen`
          );
        }
        await load();
      }
    } catch (error) {
      logger.error('Terms notice run failed', { context: CONTEXT, error: String(error) });
      toast.error('Lauf fehlgeschlagen');
    } finally {
      setBusy(null);
    }
  };

  const runTerminate = async (dryRun: boolean, key: string) => {
    try {
      setBusy(key);
      const result = await apiClient.post<TerminateResult>('/api/admin/terms-notice/terminate', {
        dryRun,
      });

      if (dryRun) {
        setTerminatePreview(result);
        toast.success(`Trockenlauf: ${result.due} Verträge wären zu beenden`);
      } else {
        setTerminatePreview(null);
        toast.success(
          `${result.due} beendet — ${result.refundsFiled ?? 0} Erstattungen angelegt, ${result.nothingOwed ?? 0} ohne Guthaben`
        );
        await load();
      }
    } catch (error) {
      logger.error('Termination run failed', { context: CONTEXT, error: String(error) });
      toast.error('Lauf fehlgeschlagen');
    } finally {
      setBusy(null);
    }
  };

  if (isLoading || !overview) {
    return (
      <ScreenLayout>
        <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="mt-4 text-text-secondary">Lädt …</p>
        </div>
      </ScreenLayout>
    );
  }

  return (
    <ScreenLayout>
      <div className="container mx-auto px-6 py-8 max-w-4xl relative z-10">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-text-primary">AGB-Mitteilung und Kündigung</h1>
          <p className="text-text-secondary text-sm">
            Die Mitteilung startet die Frist von {overview.noticeDays} Tagen — sie läuft ab
            Zugang, nicht ab dem nächsten Login. Wer zustimmt, fällt aus der Kündigung heraus.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <Stat label="Ohne Zustimmung" value={overview.pendingAcceptance} />
          <Stat
            label="Noch nicht benachrichtigt"
            value={overview.awaitingFirstNotice}
            hint="Für diese würde die Frist neu beginnen"
          />
          <Stat label="Bereits benachrichtigt" value={overview.alreadyNotified} />
          <Stat
            label="Frist abgelaufen"
            value={overview.dueForTermination}
            hint="Bereit zur Vertragsbeendigung"
          />
        </div>

        {/* Notice */}
        <section className="bg-panel border border-border rounded-xl p-5 mb-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-text-primary mb-1">
            <Mail className="w-5 h-5" />
            Mitteilung versenden
          </h2>
          <p className="text-sm text-text-secondary mb-4">
            Bei einem Versand heute endeten die Verträge am{' '}
            <strong className="text-text-primary">{formatDate(overview.wouldEndOn)}</strong>.
          </p>

          <div className="flex flex-wrap gap-2 mb-4">
            <Button
              variant="primary"
              size="sm"
              onClick={() => runNotice({ dryRun: true }, 'notice-dry')}
              disabled={!!busy}
              isLoading={busy === 'notice-dry'}
            >
              <FlaskConical className="w-4 h-4" />
              Trockenlauf
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => runNotice({ dryRun: true, reminder: true }, 'reminder-dry')}
              disabled={!!busy}
              isLoading={busy === 'reminder-dry'}
            >
              <FlaskConical className="w-4 h-4" />
              Trockenlauf Erinnerung
            </Button>
          </div>

          {noticePreview && (
            <div className="bg-surface border border-border rounded-lg p-3 mb-4 text-sm">
              <p className="text-text-primary font-medium mb-1">Ergebnis des Trockenlaufs</p>
              <ul className="text-text-secondary space-y-0.5">
                <li>{noticePreview.candidates} ohne Zustimmung</li>
                <li>{noticePreview.candidates - noticePreview.skipped} bekämen die Mitteilung</li>
                <li>{noticePreview.skipped} übersprungen (bereits benachrichtigt)</li>
                <li>Vertragsende: {formatDate(noticePreview.effectiveAt)}</li>
              </ul>
            </div>
          )}

          <ConfirmedAction
            word="SENDEN"
            label="Mitteilung senden"
            description="Versendet die Mitteilung und schreibt das Vertragsende in die betroffenen Konten. Nicht widerrufbar."
            busy={busy === 'notice-send'}
            disabled={!!busy && busy !== 'notice-send'}
            onConfirm={() => runNotice({}, 'notice-send')}
          />

          <div className="mt-3">
            <ConfirmedAction
              word="ERINNERN"
              label="Erinnerung senden"
              description="Erneuter Versand an bereits Benachrichtigte. Die ursprüngliche Frist bleibt bestehen — eine Erinnerung verlängert nichts."
              busy={busy === 'reminder-send'}
              disabled={!!busy && busy !== 'reminder-send'}
              onConfirm={() => runNotice({ reminder: true }, 'reminder-send')}
            />
          </div>
        </section>

        {/* Termination */}
        <section className="bg-panel border border-border rounded-xl p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-text-primary mb-1">
            <Gavel className="w-5 h-5" />
            Verträge beenden
          </h2>
          <p className="text-sm text-text-secondary mb-4">
            Für Konten, deren Frist abgelaufen ist. Der Lauf löscht keine Konten — er legt für
            jeden mit bezahltem Restguthaben eine Erstattung an. Die Löschung bleibt eine eigene
            Entscheidung, nach der Auszahlung.
          </p>

          {overview.dueForTermination === 0 ? (
            <p className="flex items-center gap-2 text-sm text-text-muted">
              <AlertTriangle className="w-4 h-4" />
              Aktuell ist keine Frist abgelaufen.
            </p>
          ) : (
            <>
              <Button
                variant="primary"
                size="sm"
                onClick={() => runTerminate(true, 'terminate-dry')}
                disabled={!!busy}
                isLoading={busy === 'terminate-dry'}
                className="mb-4"
              >
                <FlaskConical className="w-4 h-4" />
                Trockenlauf
              </Button>

              {terminatePreview?.users && (
                <div className="bg-surface border border-border rounded-lg p-3 mb-4 text-sm">
                  <p className="text-text-primary font-medium mb-1">
                    {terminatePreview.due} Verträge wären zu beenden
                  </p>
                  <ul className="text-text-secondary space-y-0.5 max-h-40 overflow-y-auto">
                    {terminatePreview.users.map((u) => (
                      <li key={u.userId}>{u.email}</li>
                    ))}
                  </ul>
                </div>
              )}

              <ConfirmedAction
                word="BEENDEN"
                label="Verträge beenden"
                description="Legt für alle fälligen Konten die Erstattung an. Ein zweiter Lauf legt nichts doppelt an."
                busy={busy === 'terminate-run'}
                disabled={!!busy && busy !== 'terminate-run'}
                onConfirm={() => runTerminate(false, 'terminate-run')}
              />
            </>
          )}

          <Link
            href="/admin/refunds"
            className="inline-flex items-center gap-1 mt-4 text-sm text-primary hover:underline"
          >
            Zur Erstattungswarteschlange
            <ArrowRight className="w-4 h-4" />
          </Link>
        </section>
      </div>
    </ScreenLayout>
  );
}

export default function AdminTermsNoticePage() {
  return (
    <AdminGuard>
      <TermsNoticeContent />
    </AdminGuard>
  );
}

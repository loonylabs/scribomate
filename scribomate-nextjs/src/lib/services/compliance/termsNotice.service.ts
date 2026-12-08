// src/lib/services/compliance/termsNotice.service.ts
//
// Telling everyone that the terms changed, and starting the clock.
//
// The notice period runs from receipt, not from the next login. A user who does
// not sign in for six months would otherwise never learn of the change, their
// contract would run on indefinitely, and any future change would be blocked by
// them. So the mail — not the dialog — is what sets the dates.
//
// One calendar deadline for everyone, rather than a period per person starting
// at their own login. Easier to explain, far easier to operate, and it means the
// termination run is a single query on a single date.
//
// Legal basis Art. 6(1)(b) — performance of the contract. Not marketing, so no
// opt-in and no unsubscribe link; that is stated in the mail itself.
//
// Every send writes a row to aud_tos_termination_notices with six items (sent_at, recipient, terms version, end date, paid balance,
// outcome); three of them existed nowhere before, and the outcome could not live
// on user_profiles because acceptance clears those fields. The row is written
// after a confirmed send and never updated except to record the outcome —
// see the migration for why it is a table and not two more columns.

import { getAdminClient } from '@/lib/supabase/admin';
import { logger } from '@/lib/logging';
import { sendTransactionalEmail } from '@/lib/email/brevo.client';
import {
  buildTermsChangeHtml,
  buildTermsChangeSubject,
  buildTermsChangeText,
} from '@/lib/email/templates/termsChangeNotice';
import { CURRENT_TOS_VERSION } from '@/lib/config/version.config';
import { refundService } from '@/lib/services/billing/refund.service';

const CONTEXT = 'TermsNoticeService';

/** Notice period. Generous on purpose — see the implementation plan. */
export const TERMINATION_NOTICE_DAYS = 90;

export interface NoticeRecipient {
  userId: string;
  email: string;
  displayName: string | null;
}

export interface NoticeRunResult {
  /** Recipients considered before sending. */
  candidates: number;
  sent: number;
  /** Address unusable or provider refused — the notice did not arrive. */
  failed: number;
  /** Already notified (first run only). */
  skipped: number;
  effectiveAt: string;
  failures: Array<{ userId: string; reason: string }>;
}

interface ProfileRow {
  id: string;
  email: string | null;
  display_name: string | null;
  tos_termination_notified_at: string | null;
}

class TermsNoticeService {
  private get supabase() {
    return getAdminClient();
  }

  /** The date the contract ends for anyone who does not accept. */
  effectiveDate(from: Date = new Date()): string {
    const due = new Date(from.getTime());
    due.setDate(due.getDate() + TERMINATION_NOTICE_DAYS);
    return due.toISOString();
  }

  /**
   * Everyone who has not accepted the current terms.
   *
   * Done as a difference rather than a join: `aud_tos_acceptances` holds one row
   * per acceptance, so joining would multiply profiles by their history and make
   * "has accepted" a question about rows rather than about people.
   */
  private async findUnacceptedProfiles(): Promise<ProfileRow[]> {
    const { data: accepted, error: acceptedError } = await this.supabase
      .from('aud_tos_acceptances')
      .select('user_id')
      .eq('tos_version', CURRENT_TOS_VERSION)
      .not('user_id', 'is', null);

    if (acceptedError) {
      logger.error('Failed to read ToS acceptances', {
        context: CONTEXT,
        error: acceptedError.message,
      });
      throw new Error('Could not determine who has accepted');
    }

    const acceptedIds = new Set(
      (accepted ?? []).map((row) => (row as { user_id: string }).user_id)
    );

    const { data: profiles, error: profileError } = await this.supabase
      .from('user_profiles')
      .select('id, email, display_name, tos_termination_notified_at');

    if (profileError) {
      logger.error('Failed to read profiles for notice', {
        context: CONTEXT,
        error: profileError.message,
      });
      throw new Error('Could not read recipients');
    }

    return ((profiles ?? []) as ProfileRow[]).filter((p) => !acceptedIds.has(p.id));
  }

  /**
   * Send notice to everyone who has not accepted.
   *
   * `reminder` re-sends to those already notified and leaves their dates
   * untouched — a reminder must not silently extend the period.
   */
  async run(options: { reminder?: boolean; dryRun?: boolean } = {}): Promise<NoticeRunResult> {
    const profiles = await this.findUnacceptedProfiles();

    const targets = profiles.filter((p) =>
      options.reminder ? p.tos_termination_notified_at !== null : p.tos_termination_notified_at === null
    );

    const skipped = profiles.length - targets.length;

    // A reminder keeps the original deadline; only a first notice sets one.
    const effectiveAt = this.effectiveDate();

    const result: NoticeRunResult = {
      candidates: profiles.length,
      sent: 0,
      failed: 0,
      skipped,
      effectiveAt,
      failures: [],
    };

    if (options.dryRun) {
      logger.info('Terms notice dry run', {
        context: CONTEXT,
        metadata: { candidates: profiles.length, wouldSend: targets.length, effectiveAt },
      });
      return result;
    }

    for (const profile of targets) {
      if (!profile.email) {
        // Cannot serve notice on an account without an address. Recorded rather
        // than skipped quietly: this person can never be terminated properly.
        result.failed += 1;
        result.failures.push({ userId: profile.id, reason: 'no_email' });
        logger.error('Cannot serve terms notice — profile has no address', {
          context: CONTEXT,
          metadata: { userId: profile.id },
        });
        continue;
      }

      // Naming the amount is what turns the mail from an announcement into
      // something the recipient can act on.
      const calculation = await refundService.calculateRemainingCreditRefund(profile.id);

      const deadline = options.reminder
        ? (profile.tos_termination_notified_at
            ? this.deadlineFromNotice(profile.tos_termination_notified_at)
            : effectiveAt)
        : effectiveAt;

      const data = {
        customerName: profile.display_name,
        effectiveAt: deadline,
        refundableCents: calculation.refundableCents,
        currency: calculation.currency,
        isReminder: options.reminder,
      };

      const sendResult = await sendTransactionalEmail({
        to: { email: profile.email, name: profile.display_name ?? undefined },
        subject: buildTermsChangeSubject(data),
        html: buildTermsChangeHtml(data),
        text: buildTermsChangeText(data),
        tag: options.reminder ? 'terms-change-reminder' : 'terms-change-notice',
      });

      if (!sendResult.ok) {
        result.failed += 1;
        result.failures.push({ userId: profile.id, reason: sendResult.reason });
        // Loud: an undelivered notice means the period never legitimately
        // started for this person, whatever the database says.
        logger.error('Terms notice not delivered', {
          context: CONTEXT,
          error: sendResult.detail,
          metadata: {
            userId: profile.id,
            reason: sendResult.reason,
            recipientDomain: profile.email.split('@')[1] ?? null,
          },
        });
        continue;
      }

      result.sent += 1;

      // The protocol row goes in for reminders too — a reminder is a second
      // delivery on its own date, and the record has to show everything that
      // was sent, not only what started the period.
      await this.recordNotice({
        userId: profile.id,
        email: profile.email,
        effectiveAt: deadline,
        refundableCents: calculation.refundableCents,
        currency: calculation.currency,
        credits: calculation.creditsRemaining,
        isReminder: options.reminder === true,
      });

      // Only a first notice writes the dates. Stamped after a confirmed send,
      // never before — the record must not claim a notice that failed.
      if (!options.reminder) {
        const { error } = await this.supabase
          .from('user_profiles')
          .update({
            tos_termination_notified_at: new Date().toISOString(),
            tos_termination_effective_at: effectiveAt,
          })
          .eq('id', profile.id);

        if (error) {
          logger.error('Notice sent but dates not recorded', {
            context: CONTEXT,
            error: error.message,
            metadata: { userId: profile.id },
          });
        }
      }
    }

    logger.info('Terms notice run finished', { context: CONTEXT, metadata: { ...result, failures: undefined } });
    return result;
  }

  /** Keeps a reminder on the deadline the first notice established. */
  private deadlineFromNotice(notifiedAt: string): string {
    const due = new Date(notifiedAt);
    due.setDate(due.getDate() + TERMINATION_NOTICE_DAYS);
    return due.toISOString();
  }

  /**
   * Write the protocol row for a notice that was confirmed sent.
   *
   * Never throws: a failure here must not undo a delivered notice or stop the
   * run for everyone behind this recipient. It is logged as an error because a
   * served notice without its record is exactly the gap this table closes.
   */
  private async recordNotice(entry: {
    userId: string;
    email: string;
    effectiveAt: string;
    refundableCents: number;
    currency: string;
    credits: number;
    isReminder: boolean;
  }): Promise<void> {
    const { error } = await this.supabase.from('aud_tos_termination_notices').insert({
      user_id: entry.userId,
      email_at_notice: entry.email,
      // The version whose acceptance was outstanding. Read here rather than
      // passed in, so it cannot drift from what findUnacceptedProfiles filtered on.
      tos_version: CURRENT_TOS_VERSION,
      effective_at: entry.effectiveAt,
      refundable_cents: entry.refundableCents,
      refundable_currency: entry.currency,
      credits_at_notice: entry.credits,
      is_reminder: entry.isReminder,
    });

    if (error) {
      logger.error('Terms notice sent but not recorded in the protocol', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId: entry.userId, isReminder: entry.isReminder },
      });
    }
  }

  /**
   * Close the open protocol rows for one person.
   *
   * Called from both endings: `accepted` when the user consents (the
   * precautionary termination becomes void) and `terminated` when the deadline
   * run ends the contract. Only rows without an outcome are touched, so a second
   * run cannot rewrite history — and unlike the two date fields on
   * `user_profiles`, nothing here is cleared.
   */
  async recordOutcome(userId: string, outcome: 'accepted' | 'terminated'): Promise<void> {
    const { error } = await this.supabase
      .from('aud_tos_termination_notices')
      .update({ outcome, outcome_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('outcome', null);

    if (error) {
      logger.error('Failed to record notice outcome', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId, outcome },
      });
    }
  }

  /**
   * Clear a running notice because the user accepted.
   *
   * Called from the acceptance path: consent withdraws the termination, and
   * leaving the dates would end a contract that is no longer in dispute.
   *
   * The two fields still get cleared — they drive the gate, and the termination
   * genuinely is void. What used to vanish with them was the evidence that
   * notice had been served at all; that now lives in
   * `aud_tos_termination_notices` and is marked `accepted` rather than deleted.
   */
  async clearFor(userId: string): Promise<void> {
    const { error } = await this.supabase
      .from('user_profiles')
      .update({
        tos_termination_notified_at: null,
        tos_termination_effective_at: null,
      })
      .eq('id', userId)
      .not('tos_termination_effective_at', 'is', null);

    if (error) {
      logger.error('Failed to clear termination after acceptance', {
        context: CONTEXT,
        error: error.message,
        metadata: { userId },
      });
    }

    // Unconditional: a user may accept before any deadline was set, and the
    // outcome of whatever notices did go out is still 'accepted'.
    await this.recordOutcome(userId, 'accepted');
  }

  /** Accounts whose notice period has run out. */
  async findDueTerminations(now: Date = new Date()): Promise<ProfileRow[]> {
    const { data, error } = await this.supabase
      .from('user_profiles')
      .select('id, email, display_name, tos_termination_notified_at')
      .not('tos_termination_effective_at', 'is', null)
      .lte('tos_termination_effective_at', now.toISOString());

    if (error) {
      logger.error('Failed to read due terminations', { context: CONTEXT, error: error.message });
      return [];
    }
    return (data ?? []) as ProfileRow[];
  }
}

export const termsNoticeService = new TermsNoticeService();

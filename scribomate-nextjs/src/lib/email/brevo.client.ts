/**
 * Brevo transactional email client.
 *
 * Plain fetch against the REST API rather than the SDK — one endpoint is used,
 * and a dependency would buy nothing. External URL, so `fetch` is correct here
 * (the apiFetch rule covers internal /api routes).
 *
 * Contract: sending must never break the caller. A purchase that granted
 * credits stays valid even if the confirmation mail fails; the failure is
 * logged and reported, never thrown.
 */

import { logger } from '@/lib/logging';

const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

export interface SendEmailInput {
  to: { email: string; name?: string };
  subject: string;
  html: string;
  text: string;
  /** Groups messages in the Brevo dashboard, e.g. 'order-confirmation'. */
  tag?: string;
}

export type SendEmailResult =
  | { ok: true; messageId: string | null }
  | { ok: false; reason: 'not_configured' | 'request_failed'; detail: string };

interface BrevoConfig {
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

function readConfig(): BrevoConfig | null {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const senderName = process.env.BREVO_SENDER_NAME ?? 'Scribomate';

  if (!apiKey || !senderEmail) return null;
  return { apiKey, senderEmail, senderName };
}

/** Whether email sending is configured. Used by the startup check. */
export function isEmailConfigured(): boolean {
  return readConfig() !== null;
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const config = readConfig();

  if (!config) {
    // Not an error in local setups without mail credentials — say so plainly
    // instead of pretending the mail went out.
    logger.warn('Email not sent — Brevo is not configured', {
      context: 'BrevoClient',
      metadata: { subject: input.subject },
    });
    return { ok: false, reason: 'not_configured', detail: 'BREVO_API_KEY or BREVO_SENDER_EMAIL missing' };
  }

  try {
    const response = await fetch(BREVO_ENDPOINT, {
      method: 'POST',
      headers: {
        'api-key': config.apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: config.senderEmail, name: config.senderName },
        to: [input.to],
        subject: input.subject,
        htmlContent: input.html,
        textContent: input.text,
        ...(input.tag ? { tags: [input.tag] } : {}),
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      logger.error('Brevo rejected the message', {
        context: 'BrevoClient',
        error: `HTTP ${response.status}`,
        metadata: { subject: input.subject, body: body.slice(0, 500) },
      });
      return { ok: false, reason: 'request_failed', detail: `HTTP ${response.status}` };
    }

    const data = (await response.json().catch(() => ({}))) as { messageId?: string };
    logger.info('Confirmation email sent', {
      context: 'BrevoClient',
      metadata: { subject: input.subject, messageId: data.messageId ?? null, tag: input.tag },
    });
    return { ok: true, messageId: data.messageId ?? null };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown error';
    logger.error('Failed to reach Brevo', {
      context: 'BrevoClient',
      error: detail,
      metadata: { subject: input.subject },
    });
    return { ok: false, reason: 'request_failed', detail };
  }
}

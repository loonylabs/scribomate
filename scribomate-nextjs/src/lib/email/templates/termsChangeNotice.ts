/**
 * Notice that the terms have changed — and what happens without consent.
 *
 * The mail, not the login dialog, starts the notice period. The paragraphs that
 * declare the consequence (termination date, refund of a paid balance, effect of a
 * later consent) were written by the operator's lawyer and are replaced by
 * placeholders in the public repository. Insert your own, reviewed wording.
 *
 * German only, like every legal text here.
 */

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://scribomate.ai';

export interface TermsChangeNoticeData {
  /** Display name; falls back to a neutral salutation. */
  customerName?: string | null;
  /** Date the contract ends without consent. */
  effectiveAt: string;
  /** Paid balance still on the account, in cents. Omitted when nothing is owed. */
  refundableCents?: number | null;
  currency?: string;
  /** A reminder is worded as a reminder, not as first notice. */
  isReminder?: boolean;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' }).format(new Date(iso));
}

function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildTermsChangeSubject(data: TermsChangeNoticeData): string {
  return data.isReminder
    ? 'Erinnerung: Bitte stimmen Sie den neuen AGB zu'
    : 'Wichtig: Unsere AGB haben sich geändert';
}

/** The paragraphs both renderings share, so wording cannot drift between them. */
function bodyParagraphs(data: TermsChangeNoticeData): string[] {
  const deadline = formatDate(data.effectiveAt);
  const hasBalance = (data.refundableCents ?? 0) > 0;

  return [
    data.isReminder
      ? 'wir hatten Sie bereits informiert: Unsere Allgemeinen Geschäftsbedingungen haben '
        + 'sich geändert, und Ihre Zustimmung steht noch aus.'
      : 'wir haben unsere Allgemeinen Geschäftsbedingungen überarbeitet. Damit Sie '
        + 'Scribomate weiter nutzen können, benötigen wir Ihre Zustimmung zur neuen Fassung.',

    `Sie finden die neue Fassung hier: ${APP_URL}/legal/terms`,

    'Ihre Zustimmung holen wir beim nächsten Anmelden ein — ein Klick genügt.',

    // Placeholder for the legal consequence paragraphs; keep date and amount.
    `Platzhalter – eigenen Rechtstext zur Vertragsbeendigung einsetzen (Beendigungsdatum: ${deadline}).`,

    hasBalance
      ? `Platzhalter – eigenen Rechtstext zum Restguthaben einsetzen (Betrag: `
        + `${formatMoney(data.refundableCents!, data.currency ?? 'EUR')}).`
      : 'Platzhalter – eigenen Rechtstext zum Restguthaben einsetzen.',
  ];
}

export function buildTermsChangeText(data: TermsChangeNoticeData): string {
  const salutation = data.customerName ? `Hallo ${data.customerName},` : 'Hallo,';

  return [
    salutation,
    '',
    ...bodyParagraphs(data).flatMap((p) => [p, '']),
    '─────────────────────────────────',
    'Scribomate',
    `${APP_URL}/legal/imprint`,
    '',
    'Diese Nachricht betrifft Ihren Vertrag mit uns. Sie erhalten sie unabhängig',
    'von Werbeeinstellungen.',
  ].join('\n');
}

export function buildTermsChangeHtml(data: TermsChangeNoticeData): string {
  const salutation = data.customerName ? `Hallo ${escapeHtml(data.customerName)},` : 'Hallo,';

  const paragraphs = bodyParagraphs(data)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.55;">${escapeHtml(p)}</p>`)
    .join('');

  return `<!doctype html>
<html lang="de">
<body style="margin:0;padding:24px;background:#f6f5f3;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1a1a1a;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;padding:28px;">
    <h1 style="margin:0 0 18px;font-size:20px;">${escapeHtml(buildTermsChangeSubject(data))}</h1>
    <p style="margin:0 0 14px;">${salutation}</p>
    ${paragraphs}
    <p style="margin:22px 0;">
      <a href="${APP_URL}/legal/terms"
         style="display:inline-block;background:#6d4aff;color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600;">
        Neue AGB ansehen
      </a>
    </p>
    <hr style="border:none;border-top:1px solid #e6e4e0;margin:24px 0;">
    <p style="margin:0;font-size:12px;color:#666;line-height:1.5;">
      Scribomate ·
      <a href="${APP_URL}/legal/imprint" style="color:#666;">Impressum</a><br>
      Diese Nachricht betrifft Ihren Vertrag mit uns. Sie erhalten sie unabhängig
      von Werbeeinstellungen.
    </p>
  </div>
</body>
</html>`;
}

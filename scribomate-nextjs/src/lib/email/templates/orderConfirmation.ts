/**
 * Order confirmation email — doubles as the durable medium for the statutory
 * withdrawal instruction (§ 312f BGB); an email is a durable medium.
 *
 * German only, deliberately: the English UI is switched off, and the
 * withdrawal instruction exists only in German.
 *
 * The withdrawal text is read from the same translation file the public page
 * renders, so the two cannot drift apart. A test pins the required keys.
 */

import landingDe from '../../../../public/locales/de/landing.json';

const legal = landingDe.legal as Record<string, unknown>;
const withdrawal = legal.withdrawal as Record<string, string>;

export interface OrderConfirmationData {
  /** Display name, falls back to a neutral salutation when unknown. */
  customerName?: string | null;
  /** Human-facing order number from the Lemon Squeezy dashboard. */
  orderNumber?: number | null;
  /** ISO timestamp of the purchase. */
  purchasedAt: string;
  packageName: string;
  credits: number;
  /** Amount actually charged, in cents of `currency`. */
  paidTotalCents: number;
  /** Tax portion in cents, if reported. */
  paidTaxCents?: number | null;
  currency: string;
  /** Exact consent wording the customer accepted, as stored with the purchase. */
  consentText: string;
  /**
   * Marks the message as a sample. Adds a visible banner so a test can never
   * be mistaken for a real contract confirmation — the subject prefix alone
   * disappears once the mail is forwarded or printed.
   */
  isTest?: boolean;
}

const TEST_BANNER_TEXT =
  'TESTNACHRICHT — Dies ist keine echte Bestellbestätigung. '
  + 'Bestellnummer und Beträge sind Beispielwerte.';

function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency }).format(cents / 100);
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'long' }).format(new Date(iso));
}

/** Address block of the provider, identical to the imprint. */
const PROVIDER_LINES = [
  withdrawal.addressName,
  withdrawal.addressStreet,
  withdrawal.addressCity,
  withdrawal.addressCountry,
  withdrawal.addressEmail,
];

/**
 * The model withdrawal form, reproduced in full.
 *
 * Not optional. The instruction refers to an *enclosed* model withdrawal form,
 * and this block is that enclosure: the mail carries no attachment, so the form
 * has to be part of the body. An incomplete instruction can extend the
 * withdrawal period to twelve months (a legal requirement, not a style choice).
 *
 * Reproduced rather than linked: a link is not enclosed, and a page can change
 * after the fact. This copy is what the customer received.
 */
function withdrawalFormLines(): string[] {
  return [
    withdrawal.formIntro,
    '',
    `${withdrawal.formTo}:`,
    ...PROVIDER_LINES,
    '',
    withdrawal.formDeclaration,
    '',
    withdrawal.formOrderedAt,
    withdrawal.formName,
    withdrawal.formAddress,
    withdrawal.formEmail,
    withdrawal.formDate,
    withdrawal.formSignature,
  ];
}

/** Paragraphs of the withdrawal instruction, in the order of the public page. */
function withdrawalParagraphs(): Array<{ heading?: string; body: string }> {
  return [
    { heading: withdrawal.rightTitle, body: withdrawal.rightIntro },
    { body: PROVIDER_LINES.join('\n') },
    { body: withdrawal.rightDeclaration },
    { body: withdrawal.rightDeadline },
    { heading: withdrawal.consequencesTitle, body: withdrawal.consequencesText },
    { body: withdrawal.consequencesLemonSqueezy },
    { heading: withdrawal.expiryTitle, body: withdrawal.expiryIntro },
    { body: withdrawal.expiryConditions },
    { body: withdrawal.expiryCredits },
    { heading: withdrawal.formTitle, body: withdrawalFormLines().join('\n') },
  ];
}

export function buildOrderConfirmationSubject(data: OrderConfirmationData): string {
  return data.orderNumber
    ? `Ihre Bestellung bei Scribomate (Nr. ${data.orderNumber})`
    : 'Ihre Bestellung bei Scribomate';
}

export function buildOrderConfirmationText(data: OrderConfirmationData): string {
  const salutation = data.customerName ? `Hallo ${data.customerName},` : 'Hallo,';
  const lines: string[] = [
    ...(data.isTest ? ['*** ' + TEST_BANNER_TEXT + ' ***', ''] : []),
    salutation,
    '',
    'vielen Dank für Ihren Kauf. Hier die Bestätigung Ihrer Bestellung.',
    '',
    'BESTELLÜBERSICHT',
    data.orderNumber ? `Bestellnummer: ${data.orderNumber}` : null,
    `Datum: ${formatDate(data.purchasedAt)}`,
    `Paket: ${data.packageName}`,
    `Credits: ${data.credits.toLocaleString('de-DE')}`,
    `Gezahlter Betrag: ${formatMoney(data.paidTotalCents, data.currency)}`,
    data.paidTaxCents != null && data.paidTaxCents > 0
      ? `davon Umsatzsteuer: ${formatMoney(data.paidTaxCents, data.currency)}`
      : null,
    '',
    'Platzhalter – eigene Angabe zum Verkäufer einsetzen (Zahlungsabwicklung: Lemon Squeezy).',
    '',
    'IHRE ZUSTIMMUNG BEIM KAUF',
    data.consentText,
    '',
    '─────────────────────────────────',
    'WIDERRUFSBELEHRUNG',
    '',
  ].filter((l): l is string => l !== null);

  for (const p of withdrawalParagraphs()) {
    if (p.heading) lines.push(p.heading.toUpperCase(), '');
    lines.push(p.body, '');
  }

  lines.push(
    '─────────────────────────────────',
    'ANBIETER',
    ...PROVIDER_LINES,
    '',
    'Diese E-Mail dient als Bestätigung Ihres Vertrags und als dauerhafte',
    'Bereitstellung der Widerrufsbelehrung. Bitte bewahren Sie sie auf.',
  );

  return lines.join('\n');
}

export function buildOrderConfirmationHtml(data: OrderConfirmationData): string {
  const salutation = data.customerName ? `Hallo ${escapeHtml(data.customerName)},` : 'Hallo,';

  const rows: Array<[string, string]> = [
    ...(data.orderNumber ? ([['Bestellnummer', String(data.orderNumber)]] as Array<[string, string]>) : []),
    ['Datum', formatDate(data.purchasedAt)],
    ['Paket', data.packageName],
    ['Credits', data.credits.toLocaleString('de-DE')],
    ['Gezahlter Betrag', formatMoney(data.paidTotalCents, data.currency)],
    ...(data.paidTaxCents != null && data.paidTaxCents > 0
      ? ([['davon Umsatzsteuer', formatMoney(data.paidTaxCents, data.currency)]] as Array<[string, string]>)
      : []),
  ];

  const tableRows = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#666;">${escapeHtml(label)}</td>`
        + `<td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`,
    )
    .join('');

  const instruction = withdrawalParagraphs()
    .map((p) => {
      const heading = p.heading
        ? `<h3 style="margin:24px 0 8px;font-size:15px;">${escapeHtml(p.heading)}</h3>`
        : '';
      const body = escapeHtml(p.body).replace(/\n/g, '<br>');
      return `${heading}<p style="margin:0 0 12px;line-height:1.6;">${body}</p>`;
    })
    .join('');

  return `<!doctype html>
<html lang="de"><head><meta charset="utf-8"></head>
<body style="margin:0;padding:24px;background:#f6f6f8;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1a1a1a;font-size:14px;">
<div style="max-width:640px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;">
  ${data.isTest
    ? `<p style="margin:0 0 24px;padding:12px 16px;background:#fdecea;border-left:4px solid #d93025;`
      + `font-weight:600;color:#8b1a12;line-height:1.5;">${escapeHtml(TEST_BANNER_TEXT)}</p>`
    : ''}
  <p style="margin:0 0 16px;">${salutation}</p>
  <p style="margin:0 0 24px;">vielen Dank für Ihren Kauf. Hier die Bestätigung Ihrer Bestellung.</p>

  <h2 style="font-size:16px;margin:0 0 12px;">Bestellübersicht</h2>
  <table style="border-collapse:collapse;margin-bottom:20px;">${tableRows}</table>

  <p style="margin:0 0 24px;color:#666;font-size:13px;">
    Platzhalter – eigene Angabe zum Verkäufer einsetzen (Zahlungsabwicklung: Lemon Squeezy).
  </p>

  <h2 style="font-size:16px;margin:0 0 8px;">Ihre Zustimmung beim Kauf</h2>
  <p style="margin:0 0 24px;padding:12px 16px;background:#fff8ed;border-left:3px solid #f0a020;line-height:1.6;">
    ${escapeHtml(data.consentText)}
  </p>

  <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0;">

  <h2 style="font-size:16px;margin:0 0 8px;">Widerrufsbelehrung</h2>
  ${instruction}

  <hr style="border:none;border-top:1px solid #e5e5e5;margin:32px 0;">

  <p style="margin:0 0 8px;font-weight:600;">Anbieter</p>
  <p style="margin:0 0 24px;line-height:1.6;color:#444;">${PROVIDER_LINES.map(escapeHtml).join('<br>')}</p>

  <p style="margin:0;color:#666;font-size:12px;line-height:1.6;">
    Diese E-Mail dient als Bestätigung Ihres Vertrags und als dauerhafte Bereitstellung
    der Widerrufsbelehrung. Bitte bewahren Sie sie auf.
  </p>
</div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

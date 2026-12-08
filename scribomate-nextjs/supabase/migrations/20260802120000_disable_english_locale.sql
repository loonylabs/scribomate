-- Englisch abschalten: Nutzer auf Deutsch umstellen.
--
-- Die Oberfläche liefert nur noch Deutsch aus (ENABLED_LOCALES in
-- src/lib/i18n/locale.ts). Ein Konto mit preferred_locale = 'en' bekäme sonst
-- deutsche Seiten bei englischer Einstellung — und alles, was diese Spalte
-- liest (E-Mails, Server-Rendering), entschiede sich für eine Sprache, für die
-- es keine Texte mehr gibt.
--
-- Der Grund ist eine rechtliche Anforderung: Wird der Bestellprozess auf
-- Englisch geführt, müssen Widerrufsbelehrung und AGB auf Englisch vorliegen.
-- Die gibt es nicht, also gibt es keinen englischen Bestellprozess.
--
-- Umkehrbar ist das hier NICHT: Wer vorher Englisch eingestellt hatte, muss es
-- nach einer Wiedereinschaltung erneut wählen. Der CHECK-Constraint auf der
-- Spalte bleibt unangetastet ('de' und 'en' bleiben beide gültig), damit die
-- Rückkehr allein am Feature-Schalter hängt.

UPDATE public.user_profiles
SET preferred_locale = 'de',
    updated_at = NOW()
WHERE preferred_locale <> 'de';

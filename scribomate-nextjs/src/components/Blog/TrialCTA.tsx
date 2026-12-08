/**
 * Trial CTA block for the end of blog articles.
 *
 * Mint-themed CTA that converts blog readers into trial signups.
 * Will later be swappable for a newsletter signup form once Mailchimp/Brevo
 * integration is in place.
 *
 * @since Blog CMS
 */

import Link from 'next/link';
import { Sparkles, ArrowRight } from 'lucide-react';

interface Props {
  locale: 'de' | 'en';
  currentPath: string;
}

const COPY: Record<'de' | 'en', { headline: string; body: string; cta: string }> = {
  de: {
    headline: 'Bereit, deine eigene Geschichte zu erstellen?',
    body: 'Mit Scribomate erstellst du in wenigen Minuten personalisierte Kinderbücher mit dem Namen deines Kindes — als perfektes Geschenk oder Gutenachtgeschichte.',
    cta: 'Jetzt kostenlos registrieren',
  },
  en: {
    headline: 'Ready to create your own story?',
    body: "With Scribomate you create personalized children's books with your child's name in minutes — the perfect gift or bedtime story.",
    cta: 'Register for free',
  },
};

export function TrialCTA({ locale, currentPath }: Props) {
  const copy = COPY[locale];
  const href = `/?login=true&returnUrl=${encodeURIComponent(currentPath)}`;

  return (
    <div className="my-12 rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 via-cyan-500/5 to-transparent p-6 sm:p-8 text-center">
      <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-emerald-500/20 mb-4">
        <Sparkles className="w-6 h-6 text-emerald-500" />
      </div>
      <h3 className="text-xl sm:text-2xl font-bold text-text-primary mb-2">
        {copy.headline}
      </h3>
      <p className="text-text-secondary max-w-xl mx-auto mb-5">
        {copy.body}
      </p>
      <Link
        href={href}
        className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-medium transition-colors"
      >
        {copy.cta}
        <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

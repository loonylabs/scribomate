'use client';

// src/components/layout/Footer.tsx
import React from 'react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useHydrated } from '@/lib/hooks/useHydrated';
import { extractLocaleFromPath, isMarketingPath, localizedHref } from '@/lib/i18n/locale';

export const Footer: React.FC = () => {
  const { t } = useTranslation();
  const hydrated = useHydrated();
  const pathname = usePathname() ?? '/';

  // Marketing pages get locale-prefixed links so the user stays in their
  // current language. App pages keep unprefixed links (locale comes from cookie).
  const currentLocale = extractLocaleFromPath(pathname);
  const localize = (path: string): string =>
    isMarketingPath(path) ? localizedHref(path, currentLocale) : path;

  // Use consistent fallback values during SSR to prevent hydration mismatch
  const termsText = hydrated ? t('footer.terms') : 'Terms';
  const privacyText = hydrated ? t('footer.privacy') : 'Privacy';
  const imprintText = hydrated ? t('footer.imprint') : 'Imprint';
  // Must stay reachable before a purchase is concluded (a legal requirement).
  const withdrawalText = hydrated ? t('footer.withdrawal') : 'Widerruf';
  const faqText = hydrated ? t('footer.faq') : 'FAQ';
  const blogText = hydrated ? t('footer.blog', 'Blog') : 'Blog';
  const aboutText = hydrated ? t('footer.about', 'About') : 'About';
  const copyrightText = hydrated
    ? t('footer.copyright', { year: new Date().getFullYear(), brand: 'Scribomate' })
    : `© ${new Date().getFullYear()} Scribomate`;

  return (
    <footer className="w-full border-t border-border bg-header backdrop-blur-sm shrink-0 relative z-50">
      <div className="container mx-auto px-6 py-6">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p className="text-text-muted text-xs font-medium font-sans tracking-wide">
            {copyrightText}
          </p>

          <div className="flex flex-wrap justify-center gap-x-8 gap-y-3">
            <Link
              href={localize('/blog')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {blogText}
            </Link>
            <Link
              href={localize('/faq')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {faqText}
            </Link>
            <Link
              href={localize('/legal/terms')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {termsText}
            </Link>
            <Link
              href={localize('/legal/privacy')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {privacyText}
            </Link>
            <Link
              href={localize('/legal/withdrawal')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {withdrawalText}
            </Link>
            <Link
              href={localize('/legal/imprint')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {imprintText}
            </Link>
            <Link
              href={localize('/about')}
              className="text-text-muted hover:text-text-primary transition-colors duration-200 text-xs font-medium tracking-wide uppercase hover:underline decoration-violet-500/50 underline-offset-4"
            >
              {aboutText}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

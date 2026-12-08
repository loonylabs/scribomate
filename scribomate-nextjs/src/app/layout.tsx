import type { Metadata, Viewport } from "next";
import { Inter, Lora } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { OrganizationJsonLd } from "@/components/seo/OrganizationJsonLd";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { DEFAULT_LOCALE, isValidLocale, type Locale } from "@/lib/i18n/locale";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: true,
});

// Lora carries the landing-page H1 (LCP element) post-redesign, so we
// preload it. Without preload the H1 paints in the fallback serif first
// and FOUT-swaps when Lora arrives — visible jank on the most-watched
// pixel of the site.
const lora = Lora({
  subsets: ["latin"],
  variable: "--font-lora",
  display: "swap",
  preload: true,
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#050505" },
  ],
};

/**
 * Root metadata is locale-aware via `generateMetadata`. Pages with their own
 * `generateMetadata` override it only partially — anything they don't set
 * themselves (e.g. `keywords`, `robots`, `metadataBase`) is inherited. So ALL
 * locale-dependent defaults (OG, Twitter, title, description) must be filled
 * in correctly per locale here; otherwise redirect-wrapper pages without
 * their own metadata (such as /pricing) would accidentally show German OG
 * tags on the EN variant.
 *
 * Root metadata deliberately sets no `alternates.languages`: an inherited
 * default would point the hreflang of every page without its own at the same
 * root URL. Pages with real localisation set their own `alternates` via
 * `buildAlternates` (see `src/lib/seo/hreflang.ts`).
 */
export async function generateMetadata(): Promise<Metadata> {
  const headerStore = await headers();
  const verifiedLocale = headerStore.get('x-locale');
  const locale: Locale = isValidLocale(verifiedLocale) ? verifiedLocale : DEFAULT_LOCALE;

  const isDe = locale === 'de';

  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://scribomate.ai"),
    // PWA — manifest enables Chrome's "Install app" prompt and provides
    // app-icon + theme to iOS' "Add to Home Screen" flow.
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      title: "Scribomate",
      statusBarStyle: "black-translucent",
    },
    title: {
      default: isDe
        ? "Scribomate – KI-Buch- & Geschichten-Generator"
        : "Scribomate – AI Book & Story Creator",
      template: "%s | Scribomate",
    },
    description: isDe
      ? "Erstelle personalisierte Kinderbücher, Gutenachtgeschichten und Hörbücher mit KI — von der Idee zum illustrierten Buch mit PDF/EPUB-Export in Minuten."
      : "Create personalized children's books, bedtime stories & audiobooks with AI. From idea to illustrated book with PDF/EPUB export in minutes.",
    keywords: [
      // EN -- parents
      "AI bedtime story", "AI story generator for kids", "create children's story",
      "AI audiobook creator", "bedtime story maker",
      // EN -- hobby authors
      "AI book creator", "write a book with AI", "AI story writer",
      "children's book maker", "book writing AI", "PDF EPUB book export",
      // DE -- parents
      "KI Gute Nacht Geschichte", "Kindergeschichte erstellen",
      "KI Hörbuch Kinder", "Geschichte generieren KI",
      // DE -- hobby authors
      "KI Kinderbuch schreiben", "Buch mit KI erstellen",
      "KI Buch Generator", "Geschichten schreiben KI", "PDF EPUB Export KI Buch",
      // Brand
      "Scribomate",
    ],
    authors: [{ name: "Scribomate Team" }],
    creator: "Scribomate",
    openGraph: {
      title: isDe
        ? "Scribomate – Die Geschichte, die nur für dein Kind gemacht wurde"
        : "Scribomate – The story made just for your child",
      description: isDe
        ? "Dein Kind als Hauptfigur, in Minuten fertig – illustriert und vorgelesen."
        : "Your child as the main character, ready in minutes — illustrated and read aloud.",
      type: "website",
      siteName: "Scribomate",
      locale: isDe ? "de_DE" : "en_US",
      images: [
        {
          url: `/api/og/landing/${locale}`,
          width: 1200,
          height: 630,
          alt: "Scribomate",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      site: "@scribomate",
      title: isDe
        ? "Scribomate – Die Geschichte, die nur für dein Kind gemacht wurde"
        : "Scribomate – The story made just for your child",
      description: isDe
        ? "Dein Kind als Hauptfigur, in Minuten fertig – illustriert und vorgelesen."
        : "Your child as the main character, ready in minutes — illustrated and read aloud.",
      images: [`/api/og/landing/${locale}`],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // proxy.ts sets `x-locale` (verified). Fall back to DEFAULT_LOCALE when the
  // header is missing (e.g. in tests, static generation without a request
  // context).
  const headerStore = await headers();
  const verifiedLocale = headerStore.get('x-locale');
  const lang = isValidLocale(verifiedLocale) ? verifiedLocale : DEFAULT_LOCALE;

  return (
    <html lang={lang} suppressHydrationWarning>
      <body className={`${inter.variable} ${lora.variable} antialiased`}>
        {/* Skip to main content link for accessibility */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-purple-600 focus:text-white focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-400"
        >
          Skip to main content
        </a>
        <OrganizationJsonLd />
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}

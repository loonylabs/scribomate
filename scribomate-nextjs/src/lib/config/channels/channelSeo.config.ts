/**
 * Channel SEO configuration — keyword map per channel for metadata generation.
 * EN description for Google Search, DE description for social shares in DACH.
 */

interface ChannelSeoEntry {
  en: string;
  de: string;
  keywords: string[];
}

export const CHANNEL_SEO: Record<string, ChannelSeoEntry> = {
  kids: {
    en: 'AI bedtime stories & children\'s audiobooks. Listen free on YouTube & Spotify.',
    de: 'KI Gute-Nacht-Geschichten & Kinder-Hoerbuecher. Kostenlos auf YouTube & Spotify.',
    keywords: [
      'bedtime story', 'Gute Nacht Geschichte', 'children audiobook',
      'Kinder Hoerbuch', 'AI story for kids', 'Kindergeschichte KI',
    ],
  },
  teens: {
    en: 'AI adventure & fantasy stories for teens. Listen free on YouTube & Spotify.',
    de: 'KI Abenteuer- & Fantasy-Geschichten fuer Jugendliche. Auf YouTube & Spotify.',
    keywords: [
      'teen adventure story', 'Jugend Abenteuer', 'fantasy audiobook',
      'Fantasy Hoerbuch', 'AI story teens', 'Jugendgeschichte KI',
    ],
  },
  classics: {
    en: 'Classic fairy tales & timeless stories reimagined with AI. On YouTube & Spotify.',
    de: 'Klassische Maerchen & zeitlose Geschichten neu erzaehlt mit KI.',
    keywords: [
      'fairy tale', 'Maerchen', 'classic stories', 'klassische Geschichten',
      'audiobook classics', 'Hoerbuch Klassiker',
    ],
  },
  romance: {
    en: 'AI-crafted romance & love stories. Listen on YouTube & Spotify.',
    de: 'KI-generierte Liebesgeschichten & Romanzen. Auf YouTube & Spotify.',
    keywords: [
      'romance audiobook', 'Liebesgeschichte', 'love story',
      'Romanze Hoerbuch', 'AI romance', 'Liebesroman KI',
    ],
  },
};

/**
 * Blog Cover Designs — barrel + dispatcher.
 *
 * Picks the right design component based on the post's category mapping
 * (see cover-config.ts).
 */

import { Sternennacht } from './sternennacht';
import { Brief } from './brief';
import { Notizbuch } from './notizbuch';
import { Uhr } from './uhr';
import { Konstellation } from './konstellation';
import {
  getCoverConfig,
  readingTimeKicker,
  type CoverDesignName,
} from './cover-config';
import type { BlogCategorySlug } from '@/lib/config/blog-categories.config';
import type { BlogLocale } from '@/lib/types/cms-blog.types';

export { COVER_SIZE, getCoverConfig } from './cover-config';

export interface RenderCoverInput {
  title: string;
  category: BlogCategorySlug;
  locale: BlogLocale;
  readingTimeMinutes: number | null;
}

/**
 * Returns the JSX element for a post's cover. The returned element is
 * meant to be passed straight to `new ImageResponse(...)`.
 */
export function renderCoverDesign(input: RenderCoverInput): React.ReactElement {
  const config = getCoverConfig(input.category);
  const props = {
    title: input.title,
    kicker: readingTimeKicker(input.readingTimeMinutes, input.locale),
    badge: config.badge[input.locale],
    palette: config.palette,
    locale: input.locale,
  };

  return designByName(config.design, props);
}

function designByName(
  name: CoverDesignName,
  props: {
    title: string;
    kicker: string;
    badge: string;
    palette: { color: string; tint: string; deep: string };
    locale: BlogLocale;
  },
): React.ReactElement {
  switch (name) {
    case 'sternennacht':
      return <Sternennacht {...props} />;
    case 'brief':
      return <Brief {...props} />;
    case 'notizbuch':
      return <Notizbuch {...props} />;
    case 'uhr':
      return <Uhr {...props} />;
    case 'konstellation':
      return <Konstellation {...props} />;
  }
}

/**
 * SEO Metadata UseCases
 *
 * Generate optimized metadata for video publishing (YouTube, social media).
 */

export {
  generateBookSeoUseCase,
  GenerateBookSeoUseCase,
  type BookSeoInput,
  type GenerateBookSeoRequest,
  type GenerateBookSeoResult,
} from './generate-book-seo.usecase';

export {
  generateBookTiktokUseCase,
  GenerateBookTiktokUseCase,
  type BookTiktokInput,
  type GenerateBookTiktokRequest,
  type GenerateBookTiktokResult,
} from './generate-book-tiktok.usecase';

export {
  generateBookInstagramUseCase,
  GenerateBookInstagramUseCase,
  type BookInstagramInput,
  type GenerateBookInstagramRequest,
  type GenerateBookInstagramResult,
} from './generate-book-instagram.usecase';

export {
  buildSocialContextBlock,
  type SocialSeoInput,
} from './social-context.builder';

export {
  generateSeriesSeoUseCase,
  GenerateSeriesSeoUseCase,
  type SeriesSeoInput,
  type GenerateSeriesSeoRequest,
  type GenerateSeriesSeoResult,
} from './generate-series-seo.usecase';

/**
 * @deprecated Episode SEO is now handled by Book SEO with series context.
 * Use generateBookSeoUseCase with episodeId parameter instead.
 */
export {
  generateEpisodeSeoUseCase,
  GenerateEpisodeSeoUseCase,
  type EpisodeSeoInput,
  type GenerateEpisodeSeoRequest,
  type GenerateEpisodeSeoResult,
} from './generate-episode-seo.usecase';

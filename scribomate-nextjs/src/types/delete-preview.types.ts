/**
 * Delete Preview Types
 *
 * Types for the delete preview system that allows users to see
 * what will be affected when deleting entities, and choose
 * which related entities to cascade delete.
 *
 * @since Cascade Delete Strategy Implementation
 */

/**
 * Base interface for related entities in delete preview
 */
export interface RelatedEntity {
  id: string;
  title: string;
  /** Additional info to display (e.g., "3 sections", "linked to Episode 2") */
  description?: string;
}

/**
 * Options for cascade deletion - what related entities to delete
 */
export interface CascadeDeleteOptions {
  /** Delete the linked episode when deleting a book */
  deleteEpisode?: boolean;
  /** Delete the series if it becomes empty */
  deleteEmptySeries?: boolean;
  /** Delete the world if it becomes empty */
  deleteEmptyWorld?: boolean;
  /** Delete the linked book when deleting an episode */
  deleteBook?: boolean;
  /** Delete all books in the series */
  deleteBooks?: boolean;
  /** Delete all books in the world */
  deleteWorldBooks?: boolean;
}

// =============================================================================
// Book Delete Preview
// =============================================================================

export interface BookDeletePreview {
  /** The book being deleted */
  book: {
    id: string;
    title: string;
  };

  /** Items that will ALWAYS be deleted (CASCADE) */
  willDelete: {
    sections: number;
    bookEntities: number;
    whiteboardSessions: number;
    exportJobs: number;
    ttiImages: number;
  };

  /** Related entities that can OPTIONALLY be deleted */
  canDelete: {
    /** Episode linked to this book (will become orphaned if not deleted) */
    episode?: RelatedEntity & {
      seriesId: string;
      seriesTitle: string;
    };
    /** Series that will become empty after book deletion */
    emptySeries?: RelatedEntity & {
      worldId: string;
      remainingBooks: number;
    };
    /** World that will become empty after series deletion */
    emptyWorld?: RelatedEntity & {
      remainingSeriesCount: number;
      remainingBooksCount: number;
    };
  };
}

// =============================================================================
// Series Delete Preview
// =============================================================================

export interface SeriesDeletePreview {
  /** The series being deleted */
  series: {
    id: string;
    title: string;
    worldId: string;
  };

  /** Items that will ALWAYS be deleted (CASCADE) */
  willDelete: {
    episodes: number;
  };

  /** Books that are linked to episodes in this series */
  linkedBooks: RelatedEntity[];

  /** Related entities that can OPTIONALLY be deleted */
  canDelete: {
    /** Books linked to episodes (will be unlinked if not deleted) */
    books: RelatedEntity[];
    /** World that will become empty after series deletion */
    emptyWorld?: RelatedEntity & {
      remainingSeriesCount: number;
    };
  };
}

// =============================================================================
// Episode Delete Preview
// =============================================================================

export interface EpisodeDeletePreview {
  /** The episode being deleted */
  episode: {
    id: string;
    title: string;
    seriesId: string;
    seriesTitle: string;
  };

  /** Items that will ALWAYS be deleted */
  willDelete: {
    // Episodes have no cascade dependencies
  };

  /** Related entities that can OPTIONALLY be deleted */
  canDelete: {
    /** Book linked to this episode */
    book?: RelatedEntity & {
      sectionCount: number;
      wordCount: number;
    };
    /** Series that will become empty after episode deletion */
    emptySeries?: RelatedEntity;
  };
}

// =============================================================================
// World Delete Preview
// =============================================================================

export interface WorldDeletePreview {
  /** The world being deleted */
  world: {
    id: string;
    name: string;
  };

  /** Items that will ALWAYS be deleted (CASCADE) */
  willDelete: {
    series: number;
    episodes: number;
    entities: number;
  };

  /** Books that reference this world */
  linkedBooks: RelatedEntity[];

  /** Related entities that can OPTIONALLY be deleted */
  canDelete: {
    /** Books with world_id = this world (will be unlinked if not deleted) */
    books: RelatedEntity[];
  };
}

// =============================================================================
// Book Regeneration Preview (Whiteboard "Story neu erstellen")
// =============================================================================

/**
 * A single usage that blocks regeneration cleanup. Either an entity is linked
 * to another book, or referenced from a series-episode that itself is not
 * `currentBook`. Series-usage is technically transitive via cnt_book_entities
 * (since episodes link to books, which carry the pivot), but we surface the
 * series-context separately so the UI can say "in Series 'XY'" instead of
 * just "in Book 'AB'".
 */
export type RegenerationBlockingUsage =
  | { kind: 'other-book'; bookId: string; bookTitle: string }
  | {
      kind: 'series-episode';
      episodeId: string;
      episodeTitle: string;
      seriesId: string;
      seriesTitle: string;
    };

export interface RegenerationEntityCheck {
  entityId: string;
  name: string;
  /** No blockingUsages → entity row will be DELETEd along with its pivot. */
  isOrphan: boolean;
  blockingUsages: RegenerationBlockingUsage[];
  /**
   * `cnt_entities.image_data` is non-empty → user has world-globally edited
   * this character. Info-only — does NOT block cleanup. The entity row stays
   * if it is not orphan; if it IS orphan, the world-image goes with it
   * (acceptable per the GDS01 design — GDrive files survive regardless).
   */
  hasWorldImage: boolean;
}

export interface RegenerationDependencyCheck {
  bookId: string;
  /** True iff every entity has empty blockingUsages. */
  canCleanup: boolean;
  entities: RegenerationEntityCheck[];
  /** Materialised flat list for the blocked-state UI. */
  blockedBy: Array<{ entityName: string; usage: string }>;
  willDelete: {
    bookEntityPivots: number;
    orphanEntities: number;
    bookSections: number;
    /**
     * Estimate from current `book_data.illustration.characters` + section-
     * moment counts. Used for UX only — actual GDrive files survive per
     * GDS01.
     */
    ttiImagesEstimate: number;
  };
  willReset: {
    illustrationCharacters: number;
    illustrationSections: number;
  };
}

export interface RegenerationCleanupResult {
  success: boolean;
  deleted: {
    pivots: number;
    orphanEntities: number;
    sections: number;
    /** sys_jobs_export rows removed for the book. GDrive files survive. */
    exportJobs: number;
  };
  reset: {
    illustrationCharacters: boolean;
    illustrationSections: boolean;
  };
  errors: string[];
}

// =============================================================================
// API Response Types
// =============================================================================

export interface DeletePreviewResponse<T> {
  success: boolean;
  preview: T;
}

export interface DeleteWithOptionsRequest {
  cascadeOptions?: CascadeDeleteOptions;
}

export interface DeleteWithOptionsResponse {
  success: boolean;
  deleted: {
    primary: boolean;
    episodes?: number;
    books?: number;
    series?: number;
    worlds?: number;
    sections?: number;
    entities?: number;
  };
}

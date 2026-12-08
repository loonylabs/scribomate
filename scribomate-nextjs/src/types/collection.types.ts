/**
 * Collection types for the Plot Management grouping feature.
 *
 * Collections provide lightweight many-to-many book grouping
 * (unlike series which are world-bound with 1:1 episodes).
 */

// ============================================================================
// Type unions
// ============================================================================

export type CollectionType = 'sequential' | 'thematic';

// ============================================================================
// Domain types (camelCase)
// ============================================================================

export interface Collection {
  id: string;
  userId: string;
  title: string;
  description: string;
  collectionType: CollectionType;
  createdAt: string;
  updatedAt: string;
}

export interface CollectionWithItemCount extends Collection {
  itemCount: number;
}

export interface CollectionItem {
  id: string;
  collectionId: string;
  bookId: string;
  position: number;
  addedAt: string;
}

export interface CollectionItemWithBook extends CollectionItem {
  bookTitle: string;
  bookStatus: string;
}

// ============================================================================
// Database row types (snake_case)
// ============================================================================

export interface CollectionRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  collection_type: string;
  created_at: string;
  updated_at: string;
}

export interface CollectionItemRow {
  id: string;
  collection_id: string;
  book_id: string;
  position: number;
  added_at: string;
}

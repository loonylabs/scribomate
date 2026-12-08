/**
 * ImagePicker types — section configs and selection shapes shared across the
 * generic ImagePickerModal and its consumers.
 */

import type { ThumbnailReference } from '@/lib/config/thumbnail';
import type { CharacterWithStatus } from '@/lib/hooks/illustration/useCharacterIllustrations';

/** Image reference data passed back to the parent (character + moment selections) */
export interface ImageReferenceSelection {
  id: string;
  name: string;
  description: string;
  storagePath: string;
  /** Fresh signed image URL for preview */
  imageUrl: string;
  /** Whether this is a character portrait or a moment/scene image */
  type: 'character' | 'moment';
}

/** Single variant/alternative image for a moment */
export interface MomentVariantImage {
  id: string;
  imageUrl: string;
  storagePath: string;
  variantPrompt?: string;
}

/** Moment image available for selection */
export interface MomentImageOption {
  id: string;
  title: string;
  description: string;
  storagePath: string;
  imageUrl: string;
  sectionId: string;
  sectionName: string;
  /** When present, the picker renders base + variant thumbnails grouped in a row */
  variants?: MomentVariantImage[];
}

/**
 * One section configurable per consumer.
 * - 'style'      : static style references (config + supabase bucket)
 * - 'characters' : pre-loaded character portraits
 * - 'moments'    : pre-loaded scene/moment images grouped by section
 */
export type ImagePickerSection =
  | {
      kind: 'style';
      id: string;
      label: string;
      references?: ThumbnailReference[];
      bucketName?: string;
    }
  | {
      kind: 'characters';
      id: string;
      label: string;
      characters: CharacterWithStatus[];
    }
  | {
      kind: 'moments';
      id: string;
      label: string;
      moments: MomentImageOption[];
    };

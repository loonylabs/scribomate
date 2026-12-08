/**
 * RefChips - inline preview chips for selected references.
 *
 * Two flavors:
 *  - StyleRefChips: takes string[] of refIds, looks them up in
 *    THUMBNAIL_REFERENCES, fetches signed URLs from the supabase bucket,
 *    renders as image+label chips
 *  - ImageRefChips: takes pre-loaded ImageReferenceSelection[] (URL already
 *    available), renders directly
 *
 * Both render compact horizontally-wrapping chips designed to sit next to
 * the picker-trigger button.
 */

'use client';

import React, { useEffect, useState } from 'react';
import { GDriveImage } from '@/components/shared/GDriveImage';
import { THUMBNAIL_REFERENCES } from '@/lib/config/thumbnail';
import { createClient as createBrowserClient } from '@/lib/supabase/client';
import type { ImageReferenceSelection } from '@/components/shared/ImagePicker';

const STYLE_BUCKET = 'thumbnail-style-references';

export function StyleRefChips({ ids }: { ids: string[] }) {
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const refs = ids
    .map((id) => THUMBNAIL_REFERENCES.find((r) => r.id === id))
    .filter((r): r is (typeof THUMBNAIL_REFERENCES)[number] => !!r);

  const filenamesKey = refs.map((r) => r.filename).join(',');

  useEffect(() => {
    if (refs.length === 0) return;
    const filenames = refs.map((r) => r.filename);
    const supabase = createBrowserClient();
    supabase.storage
      .from(STYLE_BUCKET)
      .createSignedUrls(filenames, 3600)
      .then(({ data }) => {
        if (!data) return;
        const urlMap: Record<string, string> = {};
        data.forEach((item, idx) => {
          if (item.signedUrl) urlMap[filenames[idx]] = item.signedUrl;
        });
        setSignedUrls(urlMap);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filenamesKey]);

  if (refs.length === 0) return null;

  return (
    <Chips>
      {refs.map((ref) => (
        <Chip
          key={ref.id}
          imageUrl={signedUrls[ref.filename]}
          label={ref.description}
          truncate
        />
      ))}
    </Chips>
  );
}

export function ImageRefChips({ refs }: { refs: ImageReferenceSelection[] }) {
  if (refs.length === 0) return null;
  return (
    <Chips>
      {refs.map((ref) => (
        <Chip key={ref.id} imageUrl={ref.imageUrl} label={ref.name} />
      ))}
    </Chips>
  );
}

function Chips({ children }: { children: React.ReactNode }) {
  // flex-1 + min-w-0 lets the chip row consume the remaining width next to
  // the trigger button without breaking to a new line. flex-nowrap with
  // overflow-x-hidden + truncate inside chips keeps it tidy on narrow widths.
  return (
    <div className="flex gap-1.5 items-center flex-1 min-w-0 flex-nowrap overflow-hidden">
      {children}
    </div>
  );
}

function Chip({
  imageUrl,
  label,
  truncate,
}: {
  imageUrl?: string;
  label: string;
  /** When true, label is hard-truncated to ~60px so chips never push the row beyond its bounds. */
  truncate?: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 rounded-md border border-border bg-panel px-1.5 py-1 shrink-0">
      {imageUrl ? (
        <GDriveImage src={imageUrl} alt={label} className="w-6 h-6 rounded-sm object-cover shrink-0" />
      ) : (
        <div className="w-6 h-6 rounded-sm bg-surface shrink-0" />
      )}
      <span
        className={
          truncate
            ? 'text-xs text-text-primary truncate max-w-[60px]'
            : 'text-xs text-text-primary'
        }
        title={label}
      >
        {label}
      </span>
    </div>
  );
}

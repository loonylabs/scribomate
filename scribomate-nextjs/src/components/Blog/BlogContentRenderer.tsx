/**
 * Server-rendered Tiptap JSON → HTML for public blog posts.
 *
 * @since Blog CMS
 */

import { generateHTML } from '@tiptap/html';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import type { JSONContent } from '@tiptap/core';
import { cn } from '@/lib/utils';

interface Props {
  content: JSONContent;
  className?: string;
}

const EXTENSIONS = [
  StarterKit.configure({
    heading: { levels: [2, 3] },
  }),
  Image.configure({ allowBase64: false }),
  Link.configure({
    openOnClick: false,
    HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' },
  }),
];

export function BlogContentRenderer({ content, className }: Props) {
  let html = '';
  try {
    html = generateHTML(content, EXTENSIONS);
  } catch (err) {
    console.error('[BlogContentRenderer] Failed to render Tiptap content', err);
    html = '<p>Inhalt konnte nicht gerendert werden.</p>';
  }

  return (
    <div
      className={cn(
        'prose prose-lg dark:prose-invert max-w-none',
        'prose-headings:font-bold prose-headings:text-text-primary',
        'prose-p:text-text-primary',
        'prose-a:text-primary hover:prose-a:underline',
        'prose-img:rounded-xl prose-img:shadow-md',
        'prose-blockquote:border-l-primary prose-blockquote:text-text-secondary',
        className,
      )}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

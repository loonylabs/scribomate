/**
 * Visible breadcrumb trail for blog pages.
 * Pairs with BreadcrumbJsonLd which provides the structured-data side.
 *
 * @since Blog Category Architecture
 */

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  name: string;
  href?: string;
}

interface Props {
  items: BreadcrumbItem[];
}

export function BlogBreadcrumbs({ items }: Props) {
  return (
    <nav
      aria-label="Breadcrumb"
      className="flex items-center gap-1 text-sm text-text-muted"
    >
      {items.map((item, idx) => (
        <span key={idx} className="flex items-center gap-1">
          {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-text-muted" />}
          {item.href ? (
            <Link href={item.href} className="hover:text-primary transition-colors">
              {item.name}
            </Link>
          ) : (
            <span className="text-text-secondary line-clamp-1">{item.name}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

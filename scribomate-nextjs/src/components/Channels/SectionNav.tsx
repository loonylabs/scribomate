/**
 * Jump-to-section navigation for channel book detail pages.
 * Adapted from ShowcaseSectionNav.
 *
 * @since Story cms04: Public Channel Pages
 */

'use client';

import { useTranslation } from 'react-i18next';

interface Section {
  id: string;
  order: number;
  name: string;
}

interface Props {
  sections: Section[];
}

export function SectionNav({ sections }: Props) {
  const { t } = useTranslation();

  const scrollToSection = (order: number) => {
    const el = document.getElementById(`section-${order}`);
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <nav className="p-4 bg-panel rounded-lg border border-border">
      <h3 className="text-sm font-semibold text-text-muted uppercase tracking-wide mb-3">
        {t('channels.tableOfContents', 'Table of Contents')}
      </h3>
      <ol className="space-y-1.5">
        {sections.map((section, index) => (
          <li key={section.id}>
            <button
              onClick={() => scrollToSection(section.order)}
              className="text-sm text-text-secondary hover:text-accent-violet
                         transition-colors text-left w-full"
            >
              <span className="text-text-muted mr-2">{index + 1}.</span>
              {section.name}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

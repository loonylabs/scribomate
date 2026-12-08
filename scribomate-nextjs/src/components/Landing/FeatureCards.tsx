'use client';

import { useTranslation } from 'react-i18next';
import { useRouter } from 'next/navigation';
import { BookOpen, ClipboardList } from 'lucide-react';

export function FeatureCards() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {/* Book Creator Card */}
      <button
        data-tour="dashboard-book-creator"
        onClick={() => router.push('/mode-type-selection')}
        className="p-5 rounded-xl bg-panel border border-border hover:border-accent-violet/50 hover:shadow-md transition-all text-left group"
      >
        <div className="w-12 h-12 rounded-lg bg-accent-violet/10 flex items-center justify-center mb-4 group-hover:bg-accent-violet/20 transition-colors">
          <BookOpen className="w-6 h-6 text-accent-violet" />
        </div>
        <h3 className="font-semibold text-text-primary mb-1">
          {t('landing.features.bookCreator.title', 'Start New Book')}
        </h3>
        <p className="text-sm text-text-secondary">
          {t('landing.features.bookCreator.description', 'Begin a fresh project')}
        </p>
      </button>

      {/* Plot Management Card */}
      <button
        onClick={() => router.push('/plot-management')}
        className="p-5 rounded-xl bg-panel border border-border hover:border-amber-500/50 hover:shadow-md transition-all text-left group"
      >
        <div className="w-12 h-12 rounded-lg bg-amber-500/10 flex items-center justify-center mb-4 group-hover:bg-amber-500/20 transition-colors">
          <ClipboardList className="w-6 h-6 text-amber-500" />
        </div>
        <h3 className="font-semibold text-text-primary mb-1">
          {t('landing.features.plotManagement.title', 'Plot Management')}
        </h3>
        <p className="text-sm text-text-secondary">
          {t('landing.features.plotManagement.description', 'Plan and organize your book ideas')}
        </p>
      </button>
    </div>
  );
}

'use client';

import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/contexts/AuthContext';
import { ScreenLayout } from '@/components/layout';
import { GradientText } from '@/components/design-system';
import { RecentBooks } from './RecentBooks';
import { FeatureCards } from './FeatureCards';

/**
 * Personalized Landing page for authenticated users
 *
 * Shows:
 * - Personalized greeting with display name
 * - Recent books with quick continue action
 * - Feature cards for Book Creator / AI Assistant
 */
export function LandingPageAuth() {
  const { t } = useTranslation();
  const { user, displayName } = useAuth();

  // Use displayName, fallback to email username, fallback to generic
  const greeting = displayName || user?.email?.split('@')[0] || 'there';

  return (
    <ScreenLayout>
      <div className="max-w-5xl mx-auto px-6 py-8">
        {/* Greeting */}
        <div className="mb-8">
          <GradientText className="text-3xl md:text-4xl font-bold">
            {t('landing.auth.greeting', { name: greeting, defaultValue: `Welcome back, ${greeting}!` })}
          </GradientText>
          <p className="text-text-secondary mt-2">
            {t('landing.auth.subtitle', 'What would you like to create today?')}
          </p>
        </div>

        {/* Main Content */}
        <div className="space-y-6">
          <RecentBooks />
          <FeatureCards />
        </div>
      </div>
    </ScreenLayout>
  );
}

export default LandingPageAuth;

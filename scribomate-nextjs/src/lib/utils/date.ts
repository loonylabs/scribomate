/**
 * Date utilities for formatting and manipulation
 */

import type { TFunction } from 'i18next';

/**
 * Format a date as relative time (e.g., "2 hours ago", "Yesterday")
 * Uses i18n translation function for localized output
 *
 * @param dateString - ISO date string to format
 * @param t - i18next translation function from useTranslation()
 * @param locale - Optional locale for fallback date formatting (defaults to 'en')
 */
export function formatRelativeTime(
  dateString: string,
  t: TFunction,
  locale: string = 'en'
): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHour = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHour / 24);

  if (diffSec < 60) return t('common.relativeTime.justNow', 'Just now');
  if (diffMin < 60) return t('common.relativeTime.minutesAgo', '{{count}} min ago', { count: diffMin });
  if (diffHour < 24) return t('common.relativeTime.hoursAgo', '{{count}}h ago', { count: diffHour });
  if (diffDay === 1) return t('common.relativeTime.yesterday', 'Yesterday');
  if (diffDay < 7) return t('common.relativeTime.daysAgo', '{{count}} days ago', { count: diffDay });
  if (diffDay < 30) return t('common.relativeTime.weeksAgo', '{{count}} weeks ago', { count: Math.floor(diffDay / 7) });

  return date.toLocaleDateString(locale);
}

/**
 * Channels layout — wraps all /channels/* pages in ScreenLayout
 * for consistent header, footer, and background.
 *
 * @since Story uf01: Public Route Access & Content Navigation
 */

import { ScreenLayout } from '@/components/layout';

export default function ChannelsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ScreenLayout>{children}</ScreenLayout>;
}

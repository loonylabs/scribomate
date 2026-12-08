'use client';

/**
 * /books Route Redirect
 *
 * This page redirects to the landing page (/). Book management is handled via:
 * - Landing page RecentBooks component
 * - BookManagementDialog modal
 *
 * This redirect exists for backwards compatibility with any cached/bookmarked URLs.
 */

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { ScreenLayout } from '@/components/layout';

export default function BooksRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/');
  }, [router]);

  // Show loading state while redirecting
  return (
    <ScreenLayout>
      <div className="flex-1 flex flex-col items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="mt-4 text-text-secondary">Redirecting...</p>
      </div>
    </ScreenLayout>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '@/lib/contexts/AuthContext';

interface Props {
  /** Where the user should land after logging in (or directly if authed). */
  targetUrl: string;
  label: string;
}

/**
 * Use-case band CTA. Anonymous → opens GlobalLoginModal with returnUrl.
 * Authenticated → routes directly to the feature.
 */
export function BandCTAClient({ targetUrl, label }: Props) {
  const router = useRouter();
  const { user, openLoginDialog } = useAuth();

  const handleClick = () => {
    if (user) {
      router.push(targetUrl);
    } else {
      openLoginDialog(targetUrl);
    }
  };

  return (
    <button
      onClick={handleClick}
      className="inline-flex items-center gap-2 rounded-full bg-text-primary text-background px-6 py-3 text-sm font-semibold hover:bg-primary transition-colors cursor-pointer"
    >
      {label}
      <ArrowRight className="w-4 h-4" />
    </button>
  );
}

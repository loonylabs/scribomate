'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/design-system';
import { LoginModal } from '@/components/shared/LoginModal';
import { BookOpen, Compass } from 'lucide-react';

interface Props {
  isPendingUser: boolean;
  /** Pre-translated CTA labels (passed from Server Component parent). */
  labels: {
    register: string;
    explore: string;
  };
}

/**
 * Client island for the Hero section CTAs.
 *
 * Owns the LoginModal open/close state, the `?reopen=login` sessionStorage
 * trick (when users click legal links inside the modal and come back), and
 * the smooth-scroll-to-#featured-section behavior. Everything else in the
 * Hero (badge, headline, subheadline) is Server-rendered.
 *
 * Texts arrive pre-translated as props so this island never imports
 * react-i18next — it stays small and decoupled from the i18n bundle on
 * the critical path.
 */
export function HeroCTAClient({ isPendingUser, labels }: Props) {
  const router = useRouter();
  const [showLoginModal, setShowLoginModal] = useState(false);

  // Reopen modal if user navigated away via legal links in TosCheckbox
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (sessionStorage.getItem('scribomate-reopen-login')) {
      sessionStorage.removeItem('scribomate-reopen-login');
      const t = setTimeout(() => setShowLoginModal(true), 0);
      return () => clearTimeout(t);
    }
  }, []);

  return (
    <>
      <div className="flex flex-col sm:flex-row gap-4">
        {isPendingUser ? (
          <Button
            variant="nav"
            size="lg"
            className="rounded-full px-7 py-3"
            onClick={() => router.push('/channels')}
          >
            <Compass className="w-5 h-5 mr-2" />
            {labels.explore}
          </Button>
        ) : (
          <Button
            variant="nav"
            size="lg"
            className="rounded-full px-7 py-3"
            onClick={() => setShowLoginModal(true)}
          >
            <BookOpen className="w-5 h-5 mr-2" />
            {labels.register}
          </Button>
        )}
      </div>

      {/* Login Modal — only needed for anonymous users */}
      {!isPendingUser && (
        <LoginModal
          isOpen={showLoginModal}
          onClose={() => setShowLoginModal(false)}
        />
      )}
    </>
  );
}

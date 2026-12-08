'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/design-system';
import { LoginModal } from '@/components/shared/LoginModal';
import { BookOpen, Compass } from 'lucide-react';

interface Props {
  isPendingUser: boolean;
  labels: {
    register: string;
    explore: string;
  };
}

/**
 * Client island for the bottom-of-page final CTA.
 * Owns its own LoginModal — independent from the Hero's instance so each
 * section can open the modal without coordinating shared state.
 */
export function FinalCTAClient({ isPendingUser, labels }: Props) {
  const router = useRouter();
  const [showLoginModal, setShowLoginModal] = useState(false);

  if (isPendingUser) {
    return (
      <Button
        variant="nav"
        size="lg"
        className="rounded-full px-7 py-3"
        onClick={() => router.push('/channels')}
      >
        <Compass className="w-5 h-5 mr-2" />
        {labels.explore}
      </Button>
    );
  }

  return (
    <>
      <Button
        variant="nav"
        size="lg"
        className="rounded-full px-7 py-3"
        onClick={() => setShowLoginModal(true)}
      >
        <BookOpen className="w-5 h-5 mr-2" />
        {labels.register}
      </Button>
      <LoginModal isOpen={showLoginModal} onClose={() => setShowLoginModal(false)} />
    </>
  );
}

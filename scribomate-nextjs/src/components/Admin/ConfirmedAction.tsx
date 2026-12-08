'use client';

/**
 * A button that will not fire until its word is typed out.
 *
 * Reserved for actions that reach every affected customer at once — sending the
 * terms notice, ending the contracts whose period has run out. Neither can be
 * recalled, and both decide dates that carry legal weight, so the cost of a
 * misplaced click is not a wrong record but a wrong obligation.
 *
 * The comparison is case-insensitive and trims: the point is deliberation, not
 * transcription accuracy.
 */

import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/design-system';

interface ConfirmedActionProps {
  /** Typed by the operator to arm the button, e.g. `SENDEN`. */
  word: string;
  label: string;
  description: string;
  busy: boolean;
  disabled?: boolean;
  onConfirm: () => void;
}

export const ConfirmedAction: React.FC<ConfirmedActionProps> = ({
  word,
  label,
  description,
  busy,
  disabled,
  onConfirm,
}) => {
  const [typed, setTyped] = useState('');
  const armed = typed.trim().toUpperCase() === word.toUpperCase();

  return (
    <div className="border border-border rounded-lg p-3 bg-surface">
      <p className="text-sm text-text-secondary mb-2">{description}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={`Zum Bestätigen "${word}" eintippen`}
          aria-label={`Bestätigung für ${label}`}
          disabled={disabled}
          className="flex-1 min-w-[220px] px-3 py-2 border border-border rounded-lg bg-panel text-text-primary text-sm"
        />
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            onConfirm();
            setTyped('');
          }}
          disabled={!armed || busy || disabled}
          isLoading={busy}
        >
          <Send className="w-4 h-4" />
          {label}
        </Button>
      </div>
    </div>
  );
};

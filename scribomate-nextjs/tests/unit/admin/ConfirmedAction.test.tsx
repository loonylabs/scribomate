// @vitest-environment jsdom
/**
 * The typed-confirmation gate.
 *
 * It guards the two actions that reach every affected customer at once: sending
 * the terms notice, which writes a contract end date into each account, and the
 * termination run, which files refunds. Neither can be recalled.
 *
 * What is tested is the gate itself — that the action cannot fire without the
 * word, that a near-miss does not count, and that the field clears afterwards so
 * a second click needs a second decision.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import { ConfirmedAction } from '@/components/Admin/ConfirmedAction';

function setup(overrides: Partial<React.ComponentProps<typeof ConfirmedAction>> = {}) {
  const onConfirm = vi.fn();
  const utils = render(
    <ConfirmedAction
      word="SENDEN"
      label="Mitteilung senden"
      description="Versendet die Mitteilung an alle."
      busy={false}
      onConfirm={onConfirm}
      {...overrides}
    />
  );
  return {
    ...utils,
    onConfirm,
    // By role without a name filter: the design-system Button swaps its label
    // for a spinner while `isLoading`, so matching on the text would only find
    // it in the idle case.
    button: screen.getByRole('button'),
    input: screen.getByLabelText(/Bestätigung für Mitteilung senden/) as HTMLInputElement,
  };
}

describe('ConfirmedAction', () => {
  it('starts disabled, so the action cannot fire on a stray click', () => {
    const { button, onConfirm } = setup();

    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('stays disabled for a near miss', () => {
    const { button, input } = setup();

    fireEvent.change(input, { target: { value: 'SENDE' } });

    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('arms once the word is typed, and then fires', () => {
    const { button, input, onConfirm } = setup();

    fireEvent.change(input, { target: { value: 'SENDEN' } });
    expect((button as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('accepts the word regardless of case and surrounding spaces', () => {
    // The point is deliberation, not transcription accuracy.
    const { button, input } = setup();

    fireEvent.change(input, { target: { value: '  senden ' } });

    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it('clears the field after firing, so a second run needs a second decision', () => {
    const { button, input } = setup();

    fireEvent.change(input, { target: { value: 'SENDEN' } });
    fireEvent.click(button);

    expect(input.value).toBe('');
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  it('cannot fire while another run is in flight', () => {
    const { button, input, onConfirm } = setup({ busy: true });

    fireEvent.change(input, { target: { value: 'SENDEN' } });
    fireEvent.click(button);

    expect(onConfirm).not.toHaveBeenCalled();
  });
});

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import WagerDialog from './WagerDialog';

function renderDialog(min: number, max: number, onWager = vi.fn()) {
  render(
    <WagerDialog
      title="Final Jeopardy!"
      category="MANHATTAN LANDMARKS"
      score={200}
      min={min}
      max={max}
      onWager={onWager}
    />,
  );
  return onWager;
}

describe('WagerDialog', () => {
  it('refuses to submit an empty box, even where $0 is a legal wager', async () => {
    // Number('') is 0, which passes a min of 0 — so an untouched field used to
    // stake $0 while appearing to read the maximum. That was the placeholder.
    renderDialog(0, 200);
    expect(screen.getByRole('button', { name: /wager/i })).toBeDisabled();
  });

  it('does not put a number in the box that the player did not choose', () => {
    renderDialog(0, 200);
    expect(screen.getByLabelText(/your wager/i)).toHaveValue(null);
  });

  it('takes a wager the player actually typed', async () => {
    const onWager = renderDialog(0, 200);
    await userEvent.type(screen.getByLabelText(/your wager/i), '150');
    await userEvent.click(screen.getByRole('button', { name: /wager/i }));
    expect(onWager).toHaveBeenCalledWith(150);
  });

  it('refuses a wager above the maximum', async () => {
    const onWager = renderDialog(5, 200);
    await userEvent.type(screen.getByLabelText(/your wager/i), '500');
    expect(screen.getByRole('button', { name: /wager/i })).toBeDisabled();
    expect(onWager).not.toHaveBeenCalled();
  });
});

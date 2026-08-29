import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsProvider, useSettings, type Settings } from './settings';

let capturedUpdate: ReturnType<typeof useSettings>['update'];

function Probe() {
  const { settings, update } = useSettings();
  capturedUpdate = update;
  return <span data-testid="mode">{settings.gameMode}</span>;
}

function renderStore() {
  return render(
    <SettingsProvider>
      <Probe />
    </SettingsProvider>,
  );
}

describe('settings store', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with defaults', () => {
    renderStore();
    expect(screen.getByTestId('mode')).toHaveTextContent('solo');
  });

  it('persists updates to localStorage and state', () => {
    renderStore();
    act(() => capturedUpdate({ gameMode: 'opponents' }));
    expect(screen.getByTestId('mode')).toHaveTextContent('opponents');
    const stored = JSON.parse(localStorage.getItem('jeopardy.settings')!) as Settings;
    expect(stored).toEqual({
      version: 1,
      gameMode: 'opponents',
      answerInput: 'typing',
      era: 'modern',
      timerSeconds: 0,
      sounds: true,
    });
  });

  it('rehydrates persisted settings on mount', () => {
    localStorage.setItem(
      'jeopardy.settings',
      JSON.stringify({ version: 1, gameMode: 'opponents', answerInput: 'typing' }),
    );
    renderStore();
    expect(screen.getByTestId('mode')).toHaveTextContent('opponents');
  });

  it('sanitizes unknown values', () => {
    localStorage.setItem(
      'jeopardy.settings',
      JSON.stringify({ version: 99, gameMode: 'cheating', answerInput: 42 }),
    );
    renderStore();
    expect(screen.getByTestId('mode')).toHaveTextContent('solo');
  });
});

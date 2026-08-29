import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';

export type Era = 'modern' | 'classic' | 'all';

export interface Settings {
  version: 1;
  /** 'opponents' becomes selectable when AI opponents ship (Phase 3). */
  gameMode: 'solo' | 'opponents';
  /** 'voice' becomes selectable when voice answering ships (Phase 4). */
  answerInput: 'typing' | 'voice';
  /** Clue era: values doubled in late 2001, so mixing eras mixes value scales. */
  era: Era;
  /** Seconds to answer a clue; 0 = no timer. */
  timerSeconds: 0 | 10 | 20 | 30;
  /** Sound effects (correct/wrong dings, Daily Double flourish). */
  sounds: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  gameMode: 'solo',
  answerInput: 'typing',
  era: 'modern',
  timerSeconds: 0,
  sounds: true,
};

const TIMER_CHOICES = [0, 10, 20, 30] as const;

const STORAGE_KEY = 'jeopardy.settings';

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_SETTINGS;
    const candidate = parsed as Partial<Settings>;
    // Unknown or corrupt values fall back to defaults, never crash.
    return {
      version: 1,
      gameMode: candidate.gameMode === 'opponents' ? 'opponents' : 'solo',
      answerInput: candidate.answerInput === 'voice' ? 'voice' : 'typing',
      era: candidate.era === 'classic' || candidate.era === 'all' ? candidate.era : 'modern',
      timerSeconds: TIMER_CHOICES.includes(candidate.timerSeconds as 0)
        ? (candidate.timerSeconds as Settings['timerSeconds'])
        : 0,
      sounds: candidate.sounds !== false,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function save(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode etc.) — settings stay session-only.
  }
}

interface SettingsContextValue {
  settings: Settings;
  update: (patch: Partial<Omit<Settings, 'version'>>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(load);
  const update = useCallback((patch: Partial<Omit<Settings, 'version'>>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      save(next);
      return next;
    });
  }, []);
  return (
    <SettingsContext.Provider value={{ settings, update }}>{children}</SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used within SettingsProvider');
  return context;
}

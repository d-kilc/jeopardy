import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useAuth } from '@/auth/AuthProvider';
import { accountApi } from '@/api';
import { resetStats } from '@/game/stats';
import { useSettings, type Settings } from '@/settings';

interface Option<K extends keyof Settings> {
  value: Settings[K];
  label: string;
  description: string;
  disabled?: string; // "coming soon" note; option is visible but not selectable
}

function SettingCard<K extends 'gameMode' | 'answerInput' | 'era' | 'timerSeconds' | 'sounds'>({
  title,
  description,
  settingKey,
  options,
}: {
  title: string;
  description: string;
  settingKey: K;
  options: Option<K>[];
}) {
  const { settings, update } = useSettings();
  const current = settings[settingKey];
  const convert = (value: string): Settings[K] => {
    if (typeof current === 'number') return Number(value) as Settings[K];
    if (typeof current === 'boolean') return (value === 'true') as Settings[K];
    return value as Settings[K];
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-gold">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={String(settings[settingKey])}
          onValueChange={(value) => update({ [settingKey]: convert(value) } as Partial<Settings>)}
        >
          {options.map((option) => (
            <div key={String(option.value)} className="flex items-start gap-3 py-1">
              <RadioGroupItem
                value={String(option.value)}
                id={`${settingKey}-${option.value}`}
                disabled={option.disabled !== undefined}
              />
              <div className="grid gap-0.5">
                <Label
                  htmlFor={`${settingKey}-${option.value}`}
                  className={option.disabled ? 'opacity-60' : ''}
                >
                  {option.label}
                  {option.disabled && (
                    <Badge variant="secondary" className="ml-2">
                      {option.disabled}
                    </Badge>
                  )}
                </Label>
                <p className="text-sm text-muted-foreground">{option.description}</p>
              </div>
            </div>
          ))}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}

function ResetStatsCard() {
  const { getToken } = useAuth();
  const [arming, setArming] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);

  // The server is the source of truth for history (ADR 0004), so a failed
  // server reset must not report success — the games are still there. Local
  // legacy games are cleared either way so a reset doesn't leave old games
  // waiting to be re-imported.
  async function reset() {
    setArming(false);
    setFailed(false);
    try {
      const token = await getToken();
      if (token) await accountApi.resetHistory(token);
      setDone(true);
    } catch {
      setFailed(true);
    } finally {
      resetStats();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-destructive">Reset stats & history</CardTitle>
        <CardDescription>
          Permanently deletes your game history, episode records, and category stats from your
          account and this device. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-3">
        {!arming ? (
          <Button variant="destructive" onClick={() => setArming(true)}>
            Reset stats…
          </Button>
        ) : (
          <>
            <Button variant="destructive" onClick={() => void reset()}>
              Yes, delete everything
            </Button>
            <Button variant="ghost" onClick={() => setArming(false)}>
              Cancel
            </Button>
          </>
        )}
        {done && <span className="text-sm text-muted-foreground">Stats cleared.</span>}
        {failed && (
          <span className="text-sm text-destructive" role="alert">
            Could not clear your account history — nothing was deleted on the server.
          </span>
        )}
      </CardContent>
    </Card>
  );
}

export default function SettingsPage() {
  return (
    <div className="mx-auto mt-4 grid max-w-2xl gap-4">
      <SettingCard
        title="Game mode"
        description="Who you're up against."
        settingKey="gameMode"
        options={[
          { value: 'solo', label: 'Single player', description: 'Just you against the board.' },
          {
            value: 'opponents',
            label: 'Versus AI opponents',
            description: 'Race AI contestants to the buzzer.',
            disabled: 'coming soon',
          },
        ]}
      />
      <SettingCard
        title="Answer input"
        description="How you give your answers."
        settingKey="answerInput"
        options={[
          { value: 'typing', label: 'Typing', description: 'Type answers into a text field.' },
          {
            value: 'voice',
            label: 'Voice',
            description: 'Speak your answers, like the show.',
            disabled: 'coming soon',
          },
        ]}
      />
      <SettingCard
        title="Clue era"
        description="Which seasons your boards draw from. Values doubled in late 2001, so mixing eras mixes value scales."
        settingKey="era"
        options={[
          {
            value: 'modern',
            label: 'Modern (2001–present)',
            description: '$200–$1,000 boards, doubled in round 2.',
          },
          {
            value: 'classic',
            label: 'Classic (1984–2001)',
            description: 'The original $100–$500 boards.',
          },
          {
            value: 'all',
            label: 'All years',
            description: 'Everything — value scales may vary between categories.',
          },
        ]}
      />
      <SettingCard
        title="Answer timer"
        description="Time pressure on each clue. Run out and it counts as a pass (or a miss on wagered clues)."
        settingKey="timerSeconds"
        options={[
          { value: 0, label: 'Off', description: 'Take all the time you need.' },
          { value: 10, label: '10 seconds', description: 'The pressure of the real show.' },
          { value: 20, label: '20 seconds', description: 'A comfortable middle ground.' },
          { value: 30, label: '30 seconds', description: 'Relaxed, but honest.' },
        ]}
      />
      <SettingCard
        title="Sound effects"
        description="Dings for correct answers, buzzes for misses, a flourish on wagers."
        settingKey="sounds"
        options={[
          { value: true, label: 'On', description: 'The full game-show experience.' },
          { value: false, label: 'Muted', description: 'Silence, for the office players.' },
        ]}
      />
      <ResetStatsCard />
    </div>
  );
}

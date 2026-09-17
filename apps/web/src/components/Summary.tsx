import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface SummaryProps {
  score: number;
  results: ClueResult[];
  skippedFinal: boolean;
  onRestart: () => void;
}

function outcome(result: ClueResult): string {
  // An overruled answer counts, but the review should not pretend the matcher
  // agreed — that is the difference between a stat and a flattering one.
  if (result.overridden) return '✓ close enough';
  if (result.correct) return '✓';
  if (result.guess === null) return result.delta < 0 ? '✗ no answer' : '— passed';
  return `✗ you said “${result.guess}”`;
}

export default function Summary({ score, results, skippedFinal, onRestart }: SummaryProps) {
  const attempted = results.filter((r) => r.guess !== null);
  const right = attempted.filter((r) => r.correct).length;
  const passed = results.filter((r) => r.guess === null && r.delta === 0).length;
  return (
    <Card className="mx-auto mt-8 max-w-3xl">
      <CardHeader className="items-center text-center">
        <CardTitle className="text-3xl font-black text-gold text-shadow-board">
          Final score: {formatMoney(score)}
        </CardTitle>
        <CardDescription className="text-base">
          {right} of {attempted.length} answered correctly
          {passed > 0 && `, ${passed} passed`}.
          {skippedFinal && ' Final Jeopardy! was skipped — you need a positive score to wager.'}
        </CardDescription>
        <Button className="mt-2" onClick={onRestart}>
          Play again
        </Button>
      </CardHeader>
      <CardContent>
        <ul className="text-left">
          {results.map((result, index) => (
            <li key={result.clue.id} className="grid gap-1 py-3">
              {index > 0 && <Separator className="mb-3" />}
              <span>
                <Badge variant="secondary" className="font-bold text-gold uppercase">
                  {result.category} — {formatMoney(result.stake)}
                  {result.clue.round === 3 && ' (Final)'}
                  {result.clue.daily_double && ' (Daily Double)'}
                </Badge>
              </span>
              <span className="text-muted-foreground">{result.clue.clue_text}</span>
              <span className={result.correct ? 'text-green-400' : 'text-red-400'}>
                {outcome(result)}
                {' · '}
                {result.correctResponse}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

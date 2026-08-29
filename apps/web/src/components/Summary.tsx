import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { ClueResult } from '@/game/types';
import { formatMoney } from '@/game/types';

interface SummaryProps {
  score: number;
  results: ClueResult[];
  onRestart: () => void;
}

export default function Summary({ score, results, onRestart }: SummaryProps) {
  const attempted = results.filter((r) => r.guess !== null);
  const right = attempted.filter((r) => r.correct).length;
  const passed = results.length - attempted.length;
  return (
    <Card className="mx-auto mt-8 max-w-3xl">
      <CardHeader className="items-center text-center">
        <CardTitle className="text-3xl font-black text-gold text-shadow-board">
          Final score: {formatMoney(score)}
        </CardTitle>
        <CardDescription className="text-base">
          {right} of {attempted.length} answered correctly
          {passed > 0 && `, ${passed} passed`}.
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
                  {result.category} — {formatMoney(result.clue.value ?? 0)}
                </Badge>
              </span>
              <span className="text-muted-foreground">{result.clue.clue_text}</span>
              <span className={result.correct ? 'text-green-400' : 'text-red-400'}>
                {result.correct
                  ? '✓'
                  : result.guess === null
                    ? '— passed'
                    : `✗ you said “${result.guess}”`}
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

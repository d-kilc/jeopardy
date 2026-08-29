import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const rules = [
  {
    title: 'Answer anything, roughly',
    body: 'Type your answer — spelling slips, word order, and missing articles are forgiven. Phrasing it as a question ("What is…") is welcome but optional.',
  },
  {
    title: 'Real clues, real stakes',
    body: 'Over 540,000 clues from four decades of aired games. Correct answers add the clue value; wrong answers subtract it. Passing is free.',
  },
  {
    title: 'The full show',
    body: 'Two rounds, hidden Daily Doubles with true-daily-double wagers, and a Final Jeopardy! wager — if you finish the rounds in the black.',
  },
];

export default function Landing() {
  return (
    <div className="mt-8 text-center">
      <p className="mx-auto max-w-2xl text-lg text-muted-foreground">
        The answer-and-question quiz classic — solo for now, AI opponents and voice answering on the
        way.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button asChild size="lg" className="px-10 text-lg font-black tracking-wider uppercase">
          <Link to="/play">Play</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className="text-lg font-bold">
          <Link to="/episodes">Play an episode</Link>
        </Button>
      </div>
      <div className="mt-12 grid gap-4 text-left sm:grid-cols-3">
        {rules.map((rule) => (
          <Card key={rule.title}>
            <CardHeader>
              <CardTitle className="text-gold">{rule.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{rule.body}</CardContent>
          </Card>
        ))}
      </div>
      <p className="mt-12 text-xs opacity-60">
        Clue data from the community{' '}
        <a
          className="underline"
          href="https://github.com/jwolle1/jeopardy_clue_dataset"
          target="_blank"
          rel="noreferrer"
        >
          jeopardy_clue_dataset
        </a>
        . A personal, non-commercial project unaffiliated with Jeopardy Productions, Inc.
      </p>
    </div>
  );
}

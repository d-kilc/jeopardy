import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="mt-16 text-center">
      <p className="text-6xl font-black text-gold text-shadow-board">$404</p>
      <p className="mt-4 text-lg text-muted-foreground">
        This page for four hundred… doesn’t exist.
      </p>
      <Button asChild className="mt-8">
        <Link to="/">Back to the board</Link>
      </Button>
    </div>
  );
}

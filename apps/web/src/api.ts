// Typed client for the FastAPI backend. In dev, Vite proxies /api to :8000.

export interface Health {
  status: string;
  clue_count: number | null;
}

export interface Clue {
  id: number;
  round: number;
  value: number | null;
  category: string;
  comments: string | null;
  clue_text: string;
  air_date: string | null;
  daily_double: boolean;
}

export interface FinalClue {
  id: number;
  category: string;
  comments: string | null;
  clue_text: string;
}

export interface CategoryBoard {
  category: string;
  clues: Clue[];
}

export interface Board {
  round: number;
  categories: CategoryBoard[];
}

export interface AnswerCheck {
  correct: boolean;
  score: number;
  correct_response: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  health: () => request<Health>('/api/health'),
  board: (round = 1) => request<Board>(`/api/board?round=${round}`),
  final: () => request<FinalClue>('/api/final'),
  checkAnswer: (clueId: number, guess: string) =>
    request<AnswerCheck>('/api/check-answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clue_id: clueId, guess }),
    }),
};

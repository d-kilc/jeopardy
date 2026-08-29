import { describe, expect, it } from 'vitest';
import { playCorrect, playFlourish, playTimesUp, playWrong } from './sounds';

// jsdom has no AudioContext — every player must degrade to a silent no-op.
describe('sounds', () => {
  it('never throws without AudioContext, enabled or not', () => {
    for (const play of [playCorrect, playWrong, playFlourish, playTimesUp]) {
      expect(() => play(true)).not.toThrow();
      expect(() => play(false)).not.toThrow();
    }
  });
});

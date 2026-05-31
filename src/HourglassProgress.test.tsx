import { describe, expect, it } from 'vitest';
import { hourglassRatios } from './HourglassProgress';

describe('hourglassRatios', () => {
  it('derives elapsed and remaining ratios from original duration', () => {
    expect(hourglassRatios({ remainingMs: 25_000, startedAt: 0, targetEndAt: 100_000, originalDurationMs: 100_000 })).toEqual({
      remainingRatio: 0.25,
      elapsedRatio: 0.75
    });
  });

  it('falls back to targetEndAt - startedAt when original duration is missing', () => {
    expect(hourglassRatios({ remainingMs: 50_000, startedAt: 10_000, targetEndAt: 110_000 })).toEqual({
      remainingRatio: 0.5,
      elapsedRatio: 0.5
    });
  });

  it('clamps unsafe values', () => {
    expect(hourglassRatios({ remainingMs: 200_000, startedAt: 10_000, targetEndAt: 110_000 }).remainingRatio).toBe(1);
    expect(hourglassRatios({ remainingMs: -1_000, startedAt: 10_000, targetEndAt: 110_000 }).elapsedRatio).toBe(1);
  });
});

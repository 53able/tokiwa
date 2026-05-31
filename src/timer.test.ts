import { describe, expect, it } from 'vitest';
import {
  DIAL_LAP_MS,
  DURATION_HISTORY_KEY,
  MAX_DURATION_MS,
  MIN_DURATION_MS,
  STORAGE_KEY,
  addDurationHistoryEntry,
  clearTimer,
  createDurationTimer,
  angleFromDuration,
  completedTurnsFromDuration,
  durationFromDial,
  durationPrecisionLabel,
  durationStepMs,
  parseStoredTimer,
  remainingMs,
  loadDurationHistory,
  loadTimer,
  parseDurationHistory,
  saveTimer,
  snapDuration
} from './timer';

describe('timer domain', () => {
  it('computes remaining time and clamps past targets at zero', () => {
    expect(remainingMs(2_000, 1_000)).toBe(1_000);
    expect(remainingMs(500, 1_000)).toBe(0);
  });

  it('creates duration timers from now plus duration', () => {
    const timer = createDurationTimer(60_000, 1_000);
    expect(timer).toMatchObject({ mode: 'duration', startedAt: 1_000, targetEndAt: 61_000, originalDurationMs: 60_000 });
  });

  it('rejects zero duration and never persists it as active state', () => {
    expect(() => createDurationTimer(0, 1_000)).toThrow(/1秒以上/);
    expect(snapDuration(0)).toBe(0);
    expect(parseStoredTimer(JSON.stringify({ mode: 'duration', startedAt: 1_000, targetEndAt: 1_000, originalDurationMs: 0 }), 1_000)).toEqual({ kind: 'empty' });
  });

  it('uses one dial turn per hour and shows the minute angle within the current turn', () => {
    expect(DIAL_LAP_MS).toBe(60 * 60 * 1000);
    expect(durationFromDial(90)).toBe(15 * 60 * 1000);
    expect(durationFromDial(180)).toBe(30 * 60 * 1000);
    expect(durationFromDial(90, 2)).toBe(2 * DIAL_LAP_MS + 15 * 60 * 1000);
    expect(angleFromDuration(2 * DIAL_LAP_MS + 30 * 60 * 1000)).toBe(180);
    expect(completedTurnsFromDuration(2 * DIAL_LAP_MS + 30 * 60 * 1000)).toBe(2);
  });

  it('automatically uses broader increments as durations get longer', () => {
    expect(durationStepMs(5 * 60 * 1000)).toBe(15_000);
    expect(durationStepMs(30 * 60 * 1000)).toBe(60_000);
    expect(durationStepMs(3 * DIAL_LAP_MS)).toBe(5 * 60_000);
    expect(durationStepMs(8 * DIAL_LAP_MS)).toBe(15 * 60_000);
    expect(durationPrecisionLabel(8 * DIAL_LAP_MS)).toMatch(/15分/);
  });

  it('caps snapped durations at the maximum', () => {
    expect(snapDuration(MAX_DURATION_MS * 2)).toBe(MAX_DURATION_MS);
    expect(snapDuration(MIN_DURATION_MS)).toBeGreaterThanOrEqual(MIN_DURATION_MS);
  });

  it('restores valid future timers and flags expired timers', () => {
    const future = JSON.stringify(createDurationTimer(60_000, 1_000));
    expect(parseStoredTimer(future, 2_000).kind).toBe('active');
    expect(parseStoredTimer(future, 62_000).kind).toBe('expired');
  });

  it('discards malformed stored state', () => {
    expect(parseStoredTimer('{bad json}', 1_000)).toEqual({ kind: 'empty' });
    expect(parseStoredTimer(JSON.stringify({ mode: 'duration' }), 1_000)).toEqual({ kind: 'empty' });
  });


  it('keeps recent duration history unique and sorted by use', () => {
    const history = addDurationHistoryEntry(
      addDurationHistoryEntry(
        addDurationHistoryEntry([], 5 * 60_000, 1_000),
        16 * DIAL_LAP_MS,
        2_000
      ),
      5 * 60_000,
      3_000
    );

    expect(history.map((entry) => entry.durationMs)).toEqual([5 * 60_000, 16 * DIAL_LAP_MS]);
    expect(history[0].usedAt).toBe(3_000);
  });

  it('parses duration history defensively and drops zero entries', () => {
    const parsed = parseDurationHistory(JSON.stringify([
      { durationMs: 0, usedAt: 1_000 },
      { durationMs: 60_000, usedAt: 2_000 },
      { durationMs: 60_100, usedAt: 3_000 },
      { durationMs: Number.NaN, usedAt: 4_000 }
    ]));

    expect(parsed).toEqual([{ durationMs: 60_000, usedAt: 3_000 }]);
    expect(parseDurationHistory('{bad json}')).toEqual([]);
  });


  it('uses only Tokiwa storage keys before deployment', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key)
    };

    expect(STORAGE_KEY).toBe('tokiwa.activeTimer.v1');
    expect(DURATION_HISTORY_KEY).toBe('tokiwa.durationHistory.v1');

    saveTimer(createDurationTimer(60_000, 2_000), storage);
    expect(loadTimer(storage, 3_000).kind).toBe('active');
    expect(store.has(STORAGE_KEY)).toBe(true);

    store.set(DURATION_HISTORY_KEY, JSON.stringify([{ durationMs: 30_000, usedAt: 1_000 }]));
    expect(loadDurationHistory(storage)).toEqual([{ durationMs: 30_000, usedAt: 1_000 }]);

    clearTimer(storage);
    expect(store.has(STORAGE_KEY)).toBe(false);
  });

  it('uses a single storage key for the active timer', () => {
    const store = new Map<string, string>();
    const storage = {
      setItem: (key: string, value: string) => store.set(key, value)
    };
    saveTimer(createDurationTimer(10_000, 1_000), storage);
    saveTimer(createDurationTimer(20_000, 2_000), storage);
    expect([...store.keys()]).toEqual([STORAGE_KEY]);
    expect(JSON.parse(store.get(STORAGE_KEY)!).mode).toBe('duration');
    expect(JSON.parse(store.get(STORAGE_KEY)!).targetEndAt).toBe(22_000);
  });
});

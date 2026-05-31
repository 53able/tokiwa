export type TimerMode = 'duration';

export interface ActiveTimer {
  targetEndAt: number;
  startedAt: number;
  mode: TimerMode;
  originalDurationMs?: number;
}

export type RestoredTimer =
  | { kind: 'active'; timer: ActiveTimer }
  | { kind: 'expired'; timer: ActiveTimer }
  | { kind: 'empty' };

export const STORAGE_KEY = 'tokiwa.activeTimer.v1';
export const DURATION_HISTORY_KEY = 'tokiwa.durationHistory.v1';
export const MIN_DURATION_MS = 1_000;
export const DIAL_LAP_MS = 60 * 60 * 1000;
export const MAX_DURATION_MS = 24 * DIAL_LAP_MS;

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function remainingMs(targetEndAt: number, now = Date.now()) {
  return Math.max(0, targetEndAt - now);
}

export function isComplete(timer: ActiveTimer, now = Date.now()) {
  return remainingMs(timer.targetEndAt, now) === 0;
}

export function createDurationTimer(durationMs: number, now = Date.now()): ActiveTimer {
  if (!Number.isFinite(durationMs) || durationMs < MIN_DURATION_MS) {
    throw new Error('時間は1秒以上にしてください。');
  }

  const safeDuration = Math.min(Math.round(durationMs), MAX_DURATION_MS);
  return {
    mode: 'duration',
    startedAt: now,
    targetEndAt: now + safeDuration,
    originalDurationMs: safeDuration
  };
}

export function durationStepMs(durationMs: number) {
  if (durationMs < 15 * 60 * 1000) return 15_000;
  if (durationMs < DIAL_LAP_MS) return 60_000;
  if (durationMs < 6 * DIAL_LAP_MS) return 5 * 60_000;
  return 15 * 60_000;
}

export function durationPrecisionLabel(durationMs: number) {
  const step = durationStepMs(durationMs || MIN_DURATION_MS);
  if (step < 60_000) return '細やか · 15秒刻み';
  if (step === 60_000) return '標準 · 1分刻み';
  if (step === 5 * 60_000) return 'ゆるやか · 5分刻み';
  return '大らか · 15分刻み';
}

export function snapDuration(durationMs: number) {
  if (!Number.isFinite(durationMs) || durationMs < MIN_DURATION_MS) return 0;
  const capped = clamp(durationMs, MIN_DURATION_MS, MAX_DURATION_MS);
  const step = durationStepMs(capped);
  return clamp(Math.round(capped / step) * step, MIN_DURATION_MS, MAX_DURATION_MS);
}

export function durationFromDial(angleDegrees: number, completedTurns = 0) {
  const normalized = ((angleDegrees % 360) + 360) % 360;
  const ratio = normalized / 360;
  const turnBase = Math.max(0, Math.floor(completedTurns)) * DIAL_LAP_MS;
  const raw = turnBase + ratio * DIAL_LAP_MS;
  return snapDuration(raw === 0 ? MIN_DURATION_MS : raw);
}

export function angleFromDuration(durationMs: number) {
  const safe = clamp(durationMs, 0, MAX_DURATION_MS);
  if (safe > 0 && safe % DIAL_LAP_MS === 0) return 360;
  return ((safe % DIAL_LAP_MS) / DIAL_LAP_MS) * 360;
}

export function completedTurnsFromDuration(durationMs: number) {
  return Math.floor(clamp(durationMs, 0, MAX_DURATION_MS) / DIAL_LAP_MS);
}

export function formatDuration(ms: number) {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

export function formatEndTime(timestamp: number, locale = 'ja-JP') {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(timestamp));
}

function isTimerLike(value: unknown): value is ActiveTimer {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<ActiveTimer>;
  return (
    candidate.mode === 'duration' &&
    typeof candidate.startedAt === 'number' &&
    Number.isFinite(candidate.startedAt) &&
    typeof candidate.targetEndAt === 'number' &&
    Number.isFinite(candidate.targetEndAt) &&
    candidate.targetEndAt > candidate.startedAt &&
    (candidate.originalDurationMs === undefined ||
      (typeof candidate.originalDurationMs === 'number' && candidate.originalDurationMs >= MIN_DURATION_MS))
  );
}

export function parseStoredTimer(raw: string | null, now = Date.now()): RestoredTimer {
  if (!raw) return { kind: 'empty' };

  try {
    const parsed = JSON.parse(raw);
    if (!isTimerLike(parsed)) return { kind: 'empty' };
    return parsed.targetEndAt > now ? { kind: 'active', timer: parsed } : { kind: 'expired', timer: parsed };
  } catch {
    return { kind: 'empty' };
  }
}

export interface DurationHistoryEntry {
  durationMs: number;
  usedAt: number;
}

const MAX_DURATION_HISTORY = 5;

function isDurationHistoryEntry(value: unknown): value is DurationHistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<DurationHistoryEntry>;
  return (
    typeof candidate.durationMs === 'number' &&
    Number.isFinite(candidate.durationMs) &&
    candidate.durationMs >= MIN_DURATION_MS &&
    candidate.durationMs <= MAX_DURATION_MS &&
    typeof candidate.usedAt === 'number' &&
    Number.isFinite(candidate.usedAt)
  );
}

export function parseDurationHistory(raw: string | null): DurationHistoryEntry[] {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const deduped = new Map<number, DurationHistoryEntry>();
    for (const entry of parsed) {
      if (!isDurationHistoryEntry(entry)) continue;
      const durationMs = snapDuration(entry.durationMs);
      if (durationMs < MIN_DURATION_MS) continue;
      const existing = deduped.get(durationMs);
      if (!existing || entry.usedAt > existing.usedAt) {
        deduped.set(durationMs, { durationMs, usedAt: entry.usedAt });
      }
    }

    return [...deduped.values()]
      .sort((a, b) => b.usedAt - a.usedAt)
      .slice(0, MAX_DURATION_HISTORY);
  } catch {
    return [];
  }
}

export function addDurationHistoryEntry(history: DurationHistoryEntry[], durationMs: number, usedAt = Date.now()) {
  const snapped = snapDuration(durationMs);
  if (snapped < MIN_DURATION_MS) return history.slice(0, MAX_DURATION_HISTORY);
  return [{ durationMs: snapped, usedAt }, ...history.filter((entry) => entry.durationMs !== snapped)].slice(0, MAX_DURATION_HISTORY);
}

export function loadDurationHistory(storage: Pick<Storage, 'getItem'> = localStorage) {
  return parseDurationHistory(storage.getItem(DURATION_HISTORY_KEY));
}

export function saveDurationHistory(history: DurationHistoryEntry[], storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(DURATION_HISTORY_KEY, JSON.stringify(history.slice(0, MAX_DURATION_HISTORY)));
}

export function saveTimer(timer: ActiveTimer, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(timer));
}

export function clearTimer(storage: Pick<Storage, 'removeItem'> = localStorage) {
  storage.removeItem(STORAGE_KEY);
}

export function loadTimer(storage: Pick<Storage, 'getItem'> = localStorage, now = Date.now()) {
  return parseStoredTimer(storage.getItem(STORAGE_KEY), now);
}

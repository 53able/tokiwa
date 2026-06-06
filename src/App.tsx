import { FormEvent, KeyboardEvent, PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTimer,
  addDurationHistoryEntry,
  DIAL_LAP_MS,
  MAX_DURATION_MS,
  MIN_DURATION_MS,
  angleFromDuration,
  clamp,
  clearTimer,
  createDurationTimer,
  completedTurnsFromDuration,
  durationFromDial,
  durationPrecisionLabel,
  durationStepMs,
  loadDurationHistory,
  formatDuration,
  formatEndTime,
  loadTimer,
  remainingMs,
  saveDurationHistory,
  saveTimer,
  snapDuration
} from './timer';
import { HourglassProgress } from './HourglassProgress';
import {
  NotificationCapability,
  getNotificationCapability,
  requestNotificationPermission,
  showTimerNotification
} from './notifications';
import { ScreenWakeLockController, WakeLockStatus } from './wakeLock';

type CompletionSource = 'live' | 'reopen';

const DEFAULT_DURATION_MS = 5 * 60 * 1000;

function useNow(intervalMs = 250) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [intervalMs]);

  return now;
}

function playCompletionTone() {
  try {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    gain.connect(ctx.destination);

    for (const [offset, frequency] of [0, 0.14, 0.28].map((offset, index) => [offset, 660 + index * 110] as const)) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.12);
    }

    window.setTimeout(() => void ctx.close(), 800);
  } catch {
    // 音は補助的な通知です。視覚的な完了表示は常に維持します。
  }
}

function timerDurationMs(timer: ActiveTimer) {
  const fallback = timer.targetEndAt - timer.startedAt;
  const candidate = Number.isFinite(timer.originalDurationMs) && timer.originalDurationMs && timer.originalDurationMs > 0
    ? timer.originalDurationMs
    : fallback;
  return Number.isFinite(candidate) && candidate > 0 ? candidate : 1;
}

function formatTenths(value: number) {
  return value.toFixed(1).replace(/\.0$/, '');
}

interface CircularDialProps {
  valueMs: number;
  onChange: (valueMs: number) => void;
}

function CircularDial({ valueMs, onChange }: CircularDialProps) {
  const dialRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ lastAngle: number; rawDurationMs: number } | null>(null);
  const angle = angleFromDuration(valueMs);
  const completedTurns = completedTurnsFromDuration(valueMs);
  const step = durationStepMs(valueMs || DEFAULT_DURATION_MS);
  const precisionLabel = durationPrecisionLabel(valueMs || DEFAULT_DURATION_MS);

  function angleFromClientPoint(clientX: number, clientY: number) {
    const rect = dialRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radians = Math.atan2(clientY - centerY, clientX - centerX);
    return ((radians * 180) / Math.PI + 90 + 360) % 360;
  }

  function shortestAngleDelta(nextAngle: number, previousAngle: number) {
    return ((nextAngle - previousAngle + 540) % 360) - 180;
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const startAngle = angleFromClientPoint(event.clientX, event.clientY);
    if (startAngle === null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const clickedDuration = durationFromDial(startAngle, completedTurns);
    onChange(clickedDuration);
    dragRef.current = { lastAngle: startAngle, rawDurationMs: clickedDuration };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const nextAngle = angleFromClientPoint(event.clientX, event.clientY);
    const drag = dragRef.current;
    if (nextAngle === null || !drag) return;
    const deltaDegrees = shortestAngleDelta(nextAngle, drag.lastAngle);
    const rawDurationMs = clamp(drag.rawDurationMs + (deltaDegrees / 360) * DIAL_LAP_MS, MIN_DURATION_MS, MAX_DURATION_MS);
    dragRef.current = { lastAngle: nextAngle, rawDurationMs };
    onChange(snapDuration(rawDurationMs));
  }

  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  }

  function adjust(delta: number) {
    onChange(snapDuration(valueMs + delta));
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
      event.preventDefault();
      adjust(step);
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
      event.preventDefault();
      adjust(-step);
    }
    if (event.key === 'PageUp') {
      event.preventDefault();
      adjust(step * 5);
    }
    if (event.key === 'PageDown') {
      event.preventDefault();
      adjust(-step * 5);
    }
    if (event.key === 'Home') {
      event.preventDefault();
      onChange(0);
    }
    if (event.key === 'End') {
      event.preventDefault();
      onChange(MAX_DURATION_MS);
    }
  }

  return (
    <section className="dial-card" aria-labelledby="duration-dial-title">
      <div className="section-heading">
        <h2 id="duration-dial-title">時の環</h2>
        <span>{formatDuration(valueMs)}</span>
      </div>
      <div
        ref={dialRef}
        className="dial"
        role="slider"
        aria-label="カウントダウン時間"
        aria-valuemin={0}
        aria-valuemax={Math.round(MAX_DURATION_MS / 1000)}
        aria-valuenow={Math.round(valueMs / 1000)}
        aria-valuetext={formatDuration(valueMs)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        data-testid="duration-dial"
      >
        <div className="dial-track" />
        <div className="dial-progress" style={{ '--dial-angle': `${angle}deg` } as React.CSSProperties} />
        <div className="dial-hand" style={{ transform: `rotate(${angle}deg)` }}>
          <span />
        </div>
        <div className="dial-center">
          <strong>{formatDuration(valueMs)}</strong>
          <small>一巡 = 1時間</small>
        </div>
      </div>
      <div className="dial-meta" aria-live="polite">
        <span>{completedTurns + 1}巡目</span>
        <span>{precisionLabel}</span>
      </div>
      <p className="dial-hint">環をなぞるように回して時間を定めます。1時間後、6時間後に刻み幅がゆるやかに大きくなります。</p>
      <div className="nudge-grid" aria-label="時間調整ボタン">
        <button type="button" onClick={() => adjust(-step * 5)} aria-label="時間を大きく減らす">−5段階</button>
        <button type="button" onClick={() => adjust(-step)} aria-label="時間を減らす">−1段階</button>
        <button type="button" onClick={() => adjust(step)} aria-label="時間を増やす">+1段階</button>
        <button type="button" onClick={() => adjust(step * 5)} aria-label="時間を大きく増やす">+5段階</button>
      </div>
    </section>
  );
}

function NotificationPanel({ capability, onCapabilityChange }: { capability: NotificationCapability; onCapabilityChange: () => void }) {
  async function handleEnable() {
    await requestNotificationPermission();
    onCapabilityChange();
  }

  return (
    <section className="notice-card" aria-labelledby="notification-title">
      <h2 id="notification-title">通知</h2>
      <p>
        この画面を開いている間は、アプリ内で確実に完了をお知らせします。システム通知は補助機能です。PWAを閉じた後の通知は、将来Web Pushを追加するまでは保証されません。
      </p>
      {capability.kind === 'permission-needed' && (
        <button type="button" className="secondary" onClick={handleEnable}>
          通知を有効にする
        </button>
      )}
      {capability.kind === 'granted' && <p className="status good">システム通知が有効です。</p>}
      {capability.kind === 'denied' && <p className="status">通知が拒否されています。アプリ内の完了表示は利用できます。</p>}
      {capability.kind === 'unsupported' && <p className="status">{capability.reason} アプリ内の完了表示は利用できます。</p>}
    </section>
  );
}

function WakeLockStatusMessage({ status }: { status: WakeLockStatus }) {
  if (status.kind === 'idle' || status.kind === 'released') return null;

  if (status.kind === 'requesting') {
    return <p className="status" data-testid="wake-lock-status">画面スリープ抑止を有効化しています。</p>;
  }

  if (status.kind === 'active') {
    return <p className="status good" data-testid="wake-lock-status">タイマー中の画面スリープ抑止が有効です。</p>;
  }

  if (status.kind === 'unsupported') {
    return <p className="status" data-testid="wake-lock-status">{status.reason} iOSでは端末の自動ロック設定に依存します。</p>;
  }

  return <p className="status" data-testid="wake-lock-status">画面スリープ抑止を有効にできませんでした。{status.reason}</p>;
}

export function App() {
  const now = useNow();
  const [durationMs, setDurationMs] = useState(DEFAULT_DURATION_MS);
  const [activeTimer, setActiveTimer] = useState<ActiveTimer | null>(null);
  const [completedTimer, setCompletedTimer] = useState<{ timer: ActiveTimer; source: CompletionSource } | null>(null);
  const [error, setError] = useState('');
  const [capability, setCapability] = useState<NotificationCapability>(() => getNotificationCapability());
  const [wakeLockStatus, setWakeLockStatus] = useState<WakeLockStatus>({ kind: 'idle' });
  const [durationHistory, setDurationHistory] = useState(() => loadDurationHistory());
  const [resetArmed, setResetArmed] = useState(false);
  const completedNotifiedRef = useRef<number | null>(null);
  const wakeLockControllerRef = useRef<ScreenWakeLockController | null>(null);

  useEffect(() => {
    const controller = new ScreenWakeLockController();
    wakeLockControllerRef.current = controller;
    const unsubscribe = controller.subscribe(setWakeLockStatus);

    return () => {
      unsubscribe();
      void controller.release('アプリを閉じたため、画面スリープ抑止を解除しました。');
      wakeLockControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const restored = loadTimer(localStorage, Date.now());
    if (restored.kind === 'active') {
      setActiveTimer(restored.timer);
    } else if (restored.kind === 'expired') {
      clearTimer();
      setCompletedTimer({ timer: restored.timer, source: 'reopen' });
    }
  }, []);

  useEffect(() => {
    if (!activeTimer) {
      setResetArmed(false);
      return;
    }

    if (!resetArmed) return;
    const id = window.setTimeout(() => setResetArmed(false), 3200);
    return () => window.clearTimeout(id);
  }, [activeTimer, resetArmed]);

  useEffect(() => {
    const controller = wakeLockControllerRef.current;
    if (!controller) return;

    if (activeTimer) {
      void controller.acquire();
      return;
    }

    void controller.release('タイマーが停止したため、画面スリープ抑止を解除しました。');
  }, [activeTimer]);

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && activeTimer) {
        void wakeLockControllerRef.current?.acquire();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [activeTimer]);

  useEffect(() => {
    if (!activeTimer) return;
    if (remainingMs(activeTimer.targetEndAt, now) > 0) return;
    if (completedNotifiedRef.current === activeTimer.targetEndAt) return;

    completedNotifiedRef.current = activeTimer.targetEndAt;
    clearTimer();
    setCompletedTimer({ timer: activeTimer, source: 'live' });
    setActiveTimer(null);
    playCompletionTone();
    void showTimerNotification('タイマー完了', 'カウントダウンが終了しました。').catch(() => false);
  }, [activeTimer, now]);

  const previewEndAt = useMemo(() => now + durationMs, [durationMs, now]);

  const remaining = activeTimer ? remainingMs(activeTimer.targetEndAt, now) : 0;
  const activeDurationMs = activeTimer ? timerDurationMs(activeTimer) : 1;
  const remainingRatio = activeTimer ? clamp(remaining / activeDurationMs, 0, 1) : 0;
  const elapsedRatio = clamp(1 - remainingRatio, 0, 1);
  const remainingPercent = Math.round(remainingRatio * 100);
  const elapsedPercent = Math.round(elapsedRatio * 100);
  const remainingTenths = formatTenths(remainingRatio * 10);
  const canStartDuration = durationMs >= MIN_DURATION_MS;

  function startTimer(event: FormEvent) {
    event.preventDefault();
    setError('');
    setCompletedTimer(null);

    try {
      const timer = createDurationTimer(durationMs, Date.now());
      saveTimer(timer);
      const nextHistory = addDurationHistoryEntry(durationHistory, timer.originalDurationMs ?? durationMs, timer.startedAt);
      saveDurationHistory(nextHistory);
      setDurationHistory(nextHistory);
      completedNotifiedRef.current = null;
      setResetArmed(false);
      setActiveTimer(timer);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'タイマーを開始できませんでした。');
    }
  }

  function resetDurationSelection() {
    setDurationMs(0);
    setError('');
  }

  function restoreDuration(duration: number) {
    setDurationMs(duration);
    setError('');
    setCompletedTimer(null);
  }

  function resetTimer() {
    clearTimer();
    completedNotifiedRef.current = null;
    setResetArmed(false);
    setActiveTimer(null);
    setCompletedTimer(null);
    setError('');
  }

  function requestReset() {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }

    resetTimer();
  }

  function refreshCapability() {
    setCapability(getNotificationCapability());
  }

  const shellStateClass = activeTimer ? 'is-running' : completedTimer ? 'has-completion' : 'is-setup';

  return (
    <main className={`app-shell ${shellStateClass}`}>
      <header className="hero">
        <p className="eyebrow">ローカル保存 PWA</p>
        <h1>時環</h1>
        <p className="brand-reading">Tokiwa</p>
        <p>円環をなぞって、これからの時間を静かに定めます。一巡は1時間。長い時間では刻み幅がゆるやかに大きくなります。</p>
      </header>

      {activeTimer ? (
        <section className="timer-card" aria-live="polite">
          <p className="eyebrow">計時中 · 時間指定</p>
          <HourglassProgress
            remainingMs={remaining}
            startedAt={activeTimer.startedAt}
            targetEndAt={activeTimer.targetEndAt}
            originalDurationMs={activeTimer.originalDurationMs}
          />
          <div className="time-display" data-testid="remaining-time">{formatDuration(remaining)}</div>
          <p>終了予定 {formatEndTime(activeTimer.targetEndAt)}</p>
          <WakeLockStatusMessage status={wakeLockStatus} />
          <div
            className="ratio-panel"
            data-testid="timer-ratio"
            role="progressbar"
            aria-label={`残り${remainingTenths}割、${remainingPercent}%。経過${elapsedPercent}%。`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={remainingPercent}
          >
            <div
              className="ratio-orbit"
              aria-hidden="true"
              style={{ '--ratio-angle': `${remainingRatio * 360}deg` } as React.CSSProperties}
            >
              <span>{remainingTenths}割</span>
            </div>
            <div className="ratio-trail" aria-hidden="true">
              <span style={{ width: `${remainingPercent}%` }} />
            </div>
          </div>
          <div className="reset-zone">
            <button
              type="button"
              className={`danger reset-button ${resetArmed ? 'is-armed' : ''}`}
              onClick={requestReset}
              aria-describedby="reset-guard-status"
            >
              {resetArmed ? 'リセット確定' : 'リセット'}
            </button>
            <p id="reset-guard-status" className="reset-guard" aria-live="polite">
              {resetArmed ? 'もう一度タップすると、このタイマーを止めて消去します。' : 'リセットにはもう一度タップが必要です。'}
            </p>
          </div>
        </section>
      ) : (
        <form className="setup-grid" onSubmit={startTimer}>
          {completedTimer && (
            <section className="complete-card" role="status" aria-live="assertive" data-testid="completion-state">
              <p className="eyebrow">タイマー完了</p>
              <h2>{completedTimer.source === 'reopen' ? '開いていない間に終了しました' : '時間になりました'}</h2>
              <p>終了時刻 {formatEndTime(completedTimer.timer.targetEndAt)}</p>
              <button type="button" className="secondary" onClick={() => setCompletedTimer(null)}>閉じる</button>
            </section>
          )}

          <section className="mode-card" aria-labelledby="setup-title">
            <p className="eyebrow">時間指定</p>
            <h2 id="setup-title">時間を設定</h2>
            <CircularDial valueMs={durationMs} onChange={setDurationMs} />
            <div className="duration-tools">
              <p className="preview" data-testid="duration-end-time">
                {canStartDuration ? `終了予定 ${formatEndTime(previewEndAt)}` : '時間を設定すると開始できます'}
              </p>
              <button type="button" className="secondary reset-duration" onClick={resetDurationSelection} disabled={durationMs === 0}>
                0に戻す
              </button>
            </div>

            {durationHistory.length > 0 && (
              <section className="history-panel" aria-label="最近使った時間">
                <p>最近使った時間</p>
                <div className="history-list">
                  {durationHistory.map((entry) => (
                    <button
                      type="button"
                      className="history-chip"
                      key={entry.durationMs}
                      onClick={() => restoreDuration(entry.durationMs)}
                      aria-label={`復元 ${formatDuration(entry.durationMs)}`}
                    >
                      {formatDuration(entry.durationMs)}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {error && <p className="error" role="alert">{error}</p>}
            <button type="submit" className="primary" disabled={!canStartDuration}>
              開始
            </button>
          </section>
        </form>
      )}

      <NotificationPanel capability={capability} onCapabilityChange={refreshCapability} />

      <footer>
        <p>ローカルで動作します。v1ではアカウント、同期、バックエンド、複数タイマーは使いません。</p>
      </footer>
    </main>
  );
}

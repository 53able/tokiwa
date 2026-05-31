import { CSSProperties } from 'react';
import { clamp } from './timer';

interface HourglassProgressProps {
  remainingMs: number;
  startedAt: number;
  targetEndAt: number;
  originalDurationMs?: number;
}

function safeDurationDenominator(startedAt: number, targetEndAt: number, originalDurationMs?: number) {
  const fallback = targetEndAt - startedAt;
  const candidate = Number.isFinite(originalDurationMs) && originalDurationMs && originalDurationMs > 0 ? originalDurationMs : fallback;
  return Number.isFinite(candidate) && candidate > 0 ? candidate : 1;
}

export function hourglassRatios({ remainingMs, startedAt, targetEndAt, originalDurationMs }: HourglassProgressProps) {
  const denominator = safeDurationDenominator(startedAt, targetEndAt, originalDurationMs);
  const remainingRatio = clamp(remainingMs / denominator, 0, 1);
  return {
    remainingRatio,
    elapsedRatio: clamp(1 - remainingRatio, 0, 1)
  };
}

export function HourglassProgress(props: HourglassProgressProps) {
  const { remainingRatio, elapsedRatio } = hourglassRatios(props);
  const topHeight = Math.round(remainingRatio * 58);
  const bottomHeight = Math.round(elapsedRatio * 58);
  const topY = 16 + (58 - topHeight);
  const bottomY = 86 + (58 - bottomHeight);

  return (
    <div
      className="hourglass-progress"
      data-testid="running-hourglass"
      aria-hidden="true"
      style={{
        '--elapsed-ratio': elapsedRatio,
        '--remaining-ratio': remainingRatio
      } as CSSProperties}
    >
      <svg className="hourglass-svg" viewBox="0 0 96 160" focusable="false">
        <defs>
          <clipPath id="hourglass-top-clip">
            <path d="M23 16H73C70 42 58 62 48 76C38 62 26 42 23 16Z" />
          </clipPath>
          <clipPath id="hourglass-bottom-clip">
            <path d="M48 84C58 98 70 118 73 144H23C26 118 38 98 48 84Z" />
          </clipPath>
          <linearGradient id="hourglass-frame-gradient" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff7d6" />
            <stop offset="0.5" stopColor="#d9a441" />
            <stop offset="1" stopColor="#7dd3fc" />
          </linearGradient>
          <linearGradient id="hourglass-sand-gradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff1a8" />
            <stop offset="1" stopColor="#c98b2b" />
          </linearGradient>
        </defs>

        <path className="hourglass-glass" d="M23 16H73C70 42 58 62 48 76C38 62 26 42 23 16Z" />
        <path className="hourglass-glass" d="M48 84C58 98 70 118 73 144H23C26 118 38 98 48 84Z" />

        <rect className="hourglass-sand hourglass-sand-top" x="22" y={topY} width="52" height={topHeight} clipPath="url(#hourglass-top-clip)" />
        <rect className="hourglass-sand hourglass-sand-bottom" x="22" y={bottomY} width="52" height={bottomHeight} clipPath="url(#hourglass-bottom-clip)" />
        <path className="hourglass-stream" d="M48 76V86" />

        <path className="hourglass-frame" d="M18 10H78M18 150H78M23 16H73C70 42 58 62 48 76C38 62 26 42 23 16ZM48 84C58 98 70 118 73 144H23C26 118 38 98 48 84Z" />
      </svg>
      <div className="hourglass-shadow" />
    </div>
  );
}

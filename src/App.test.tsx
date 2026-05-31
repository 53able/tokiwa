import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { STORAGE_KEY } from './timer';

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe('App', () => {
  it('renders duration mode with circular dial and non-pointer controls', () => {
    render(<App />);
    expect(screen.getByRole('slider', { name: /カウントダウン時間/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^時間を増やす$/ })).toBeInTheDocument();
    expect(screen.getByTestId('duration-end-time')).toHaveTextContent(/終了予定/);
    expect(screen.getByText(/一巡 = 1時間/)).toBeInTheDocument();
    expect(screen.getAllByText(/刻み幅がゆるやかに大きく/).length).toBeGreaterThan(0);
  });

  it('starts a duration timer and stores one active timer', async () => {
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /開始/ }));
    expect(screen.getByTestId('remaining-time')).toBeInTheDocument();
    expect(screen.getByTestId('running-hourglass')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByTestId('timer-ratio')).toHaveTextContent(/割/);
    expect(screen.getByTestId('timer-ratio')).toHaveAccessibleName(/残り/);
    expect(screen.getByRole('progressbar', { name: /残り/ })).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.mode).toBe('duration');
    expect(Array.isArray(stored)).toBe(false);
  });

  it('does not render a separate date/time setup mode', () => {
    render(<App />);
    expect(screen.queryByRole('tab', { name: /date & time/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('datetime-input')).not.toBeInTheDocument();
    expect(screen.getByText('時間指定')).toBeInTheDocument();
  });
});

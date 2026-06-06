import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { STORAGE_KEY } from './timer';

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: undefined
  });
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
    expect(screen.getByTestId('wake-lock-status')).toHaveTextContent(/画面スリープ抑止に対応していません/);
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(stored.mode).toBe('duration');
    expect(Array.isArray(stored)).toBe(false);
  });

  it('requests wake lock while a timer is active and releases it when reset', async () => {
    const sentinel = new EventTarget() as EventTarget & { released: boolean; release: ReturnType<typeof vi.fn> };
    sentinel.released = false;
    sentinel.release = vi.fn(async () => {
      sentinel.released = true;
      sentinel.dispatchEvent(new Event('release'));
    });
    const request = vi.fn(async () => sentinel);
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request }
    });

    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: /開始/ }));

    await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
    expect(await screen.findByText(/画面スリープ抑止が有効/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    await userEvent.click(screen.getByRole('button', { name: 'リセット確定' }));

    await waitFor(() => expect(sentinel.release).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('wake-lock-status')).not.toBeInTheDocument();
  });

  it('does not render a separate date/time setup mode', () => {
    render(<App />);
    expect(screen.queryByRole('tab', { name: /date & time/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('datetime-input')).not.toBeInTheDocument();
    expect(screen.getByText('時間指定')).toBeInTheDocument();
  });
});

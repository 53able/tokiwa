export type WakeLockStatus =
  | { kind: 'idle' }
  | { kind: 'requesting' }
  | { kind: 'active' }
  | { kind: 'released'; reason: string }
  | { kind: 'unsupported'; reason: string }
  | { kind: 'error'; reason: string };

type WakeLockType = 'screen';

type WakeLockSentinelLike = EventTarget & {
  released?: boolean;
  release: () => Promise<void>;
};

type WakeLockNavigatorLike = Navigator & {
  wakeLock?: {
    request: (type: WakeLockType) => Promise<WakeLockSentinelLike>;
  };
};

type WakeLockListener = (status: WakeLockStatus) => void;

const UNSUPPORTED_REASON = 'このブラウザでは画面スリープ抑止に対応していません。';
const RELEASED_REASON = '画面スリープ抑止は解除されました。';

function errorReason(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return '画面スリープ抑止を有効にできませんでした。';
}

export function getWakeLockSupport(nav: Navigator = navigator): WakeLockStatus {
  const maybeNavigator = nav as WakeLockNavigatorLike;
  if (!maybeNavigator.wakeLock || typeof maybeNavigator.wakeLock.request !== 'function') {
    return { kind: 'unsupported', reason: UNSUPPORTED_REASON };
  }

  return { kind: 'idle' };
}

export class ScreenWakeLockController {
  private sentinel: WakeLockSentinelLike | null = null;
  private status: WakeLockStatus;
  private listeners = new Set<WakeLockListener>();
  private readonly nav: WakeLockNavigatorLike;

  constructor(nav: Navigator = navigator) {
    this.nav = nav as WakeLockNavigatorLike;
    this.status = getWakeLockSupport(nav);
  }

  getSnapshot() {
    return this.status;
  }

  subscribe(listener: WakeLockListener) {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  async acquire() {
    if (!this.nav.wakeLock || typeof this.nav.wakeLock.request !== 'function') {
      this.setStatus({ kind: 'unsupported', reason: UNSUPPORTED_REASON });
      return this.status;
    }

    if (this.sentinel && !this.sentinel.released) {
      this.setStatus({ kind: 'active' });
      return this.status;
    }

    this.setStatus({ kind: 'requesting' });

    try {
      const sentinel = await this.nav.wakeLock.request('screen');
      this.sentinel = sentinel;
      sentinel.addEventListener('release', this.handleSentinelRelease, { once: true });
      this.setStatus({ kind: 'active' });
    } catch (error) {
      this.sentinel = null;
      this.setStatus({ kind: 'error', reason: errorReason(error) });
    }

    return this.status;
  }

  async release(reason = RELEASED_REASON) {
    const sentinel = this.sentinel;
    this.sentinel = null;

    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch (error) {
        this.setStatus({ kind: 'error', reason: errorReason(error) });
        return this.status;
      }
    }

    this.setStatus({ kind: 'released', reason });
    return this.status;
  }

  private handleSentinelRelease = () => {
    this.sentinel = null;
    this.setStatus({ kind: 'released', reason: RELEASED_REASON });
  };

  private setStatus(status: WakeLockStatus) {
    this.status = status;
    for (const listener of this.listeners) listener(status);
  }
}

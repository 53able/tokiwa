import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNotificationCapability } from './notifications';

describe('notification capability', () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(globalThis, 'navigator', { value: originalNavigator, configurable: true });
  });

  function stubNavigatorWithServiceWorker() {
    Object.defineProperty(globalThis, 'navigator', {
      value: { serviceWorker: {} },
      configurable: true
    });
  }

  it('reports unsupported when Notification is unavailable', () => {
    stubNavigatorWithServiceWorker();
    const fakeWindow = {} as Window & typeof globalThis;
    expect(getNotificationCapability(fakeWindow).kind).toBe('unsupported');
  });

  it('reports permission states', () => {
    stubNavigatorWithServiceWorker();
    expect(getNotificationCapability({ Notification: { permission: 'default' } } as unknown as Window & typeof globalThis)).toEqual({ kind: 'permission-needed' });
    expect(getNotificationCapability({ Notification: { permission: 'denied' } } as unknown as Window & typeof globalThis)).toEqual({ kind: 'denied' });
    expect(getNotificationCapability({ Notification: { permission: 'granted' } } as unknown as Window & typeof globalThis)).toEqual({ kind: 'granted' });
  });
});

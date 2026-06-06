import { describe, expect, it, vi } from 'vitest';
import { ScreenWakeLockController, getWakeLockSupport } from './wakeLock';

function createSentinel() {
  const target = new EventTarget() as EventTarget & { released: boolean; release: ReturnType<typeof vi.fn> };
  target.released = false;
  target.release = vi.fn(async () => {
    target.released = true;
    target.dispatchEvent(new Event('release'));
  });
  return target;
}

describe('wake lock capability', () => {
  it('reports unsupported browsers explicitly', () => {
    const nav = {} as Navigator;
    expect(getWakeLockSupport(nav)).toEqual({
      kind: 'unsupported',
      reason: 'このブラウザでは画面スリープ抑止に対応していません。'
    });
  });

  it('requests a screen wake lock and publishes active state', async () => {
    const sentinel = createSentinel();
    const request = vi.fn(async () => sentinel);
    const controller = new ScreenWakeLockController({ wakeLock: { request } } as unknown as Navigator);
    const statuses: string[] = [];
    controller.subscribe((status) => statuses.push(status.kind));

    await controller.acquire();

    expect(request).toHaveBeenCalledWith('screen');
    expect(controller.getSnapshot()).toEqual({ kind: 'active' });
    expect(statuses).toEqual(['idle', 'requesting', 'active']);
  });

  it('reuses an active sentinel instead of requesting twice', async () => {
    const sentinel = createSentinel();
    const request = vi.fn(async () => sentinel);
    const controller = new ScreenWakeLockController({ wakeLock: { request } } as unknown as Navigator);

    await controller.acquire();
    await controller.acquire();

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('releases an active sentinel and publishes released state', async () => {
    const sentinel = createSentinel();
    const controller = new ScreenWakeLockController({ wakeLock: { request: vi.fn(async () => sentinel) } } as unknown as Navigator);

    await controller.acquire();
    await controller.release('停止しました。');

    expect(sentinel.release).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot()).toEqual({ kind: 'released', reason: '停止しました。' });
  });

  it('publishes released state when the browser releases the sentinel', async () => {
    const sentinel = createSentinel();
    const controller = new ScreenWakeLockController({ wakeLock: { request: vi.fn(async () => sentinel) } } as unknown as Navigator);

    await controller.acquire();
    sentinel.dispatchEvent(new Event('release'));

    expect(controller.getSnapshot()).toEqual({
      kind: 'released',
      reason: '画面スリープ抑止は解除されました。'
    });
  });

  it('publishes request errors without throwing', async () => {
    const controller = new ScreenWakeLockController({
      wakeLock: { request: vi.fn(async () => { throw new Error('NotAllowedError'); }) }
    } as unknown as Navigator);

    await controller.acquire();

    expect(controller.getSnapshot()).toEqual({ kind: 'error', reason: 'NotAllowedError' });
  });
});

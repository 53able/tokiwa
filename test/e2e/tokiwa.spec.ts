import { expect, test } from '@playwright/test';

async function expectNoDocumentScroll(page) {
  const metrics = await page.evaluate(() => {
    const app = document.querySelector('.app-shell');
    const appRect = app?.getBoundingClientRect();
    return {
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      documentScrollHeight: document.documentElement.scrollHeight,
      bodyScrollHeight: document.body.scrollHeight,
      documentScrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      appBottom: appRect?.bottom ?? 0,
      appTop: appRect?.top ?? 0
    };
  });
  expect(metrics.documentScrollHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1);
  expect(metrics.bodyScrollHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1);
  expect(metrics.documentScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.bodyScrollWidth).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.appTop).toBeGreaterThanOrEqual(-1);
  expect(metrics.appBottom).toBeLessThanOrEqual(metrics.viewportHeight + 1);
}

async function expectActionableWithinViewport(page, locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;

  const hitTarget = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return Boolean(el?.closest('button, [role=slider]'));
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });

  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
  expect(hitTarget).toBe(true);
}

async function expectElementWithinViewport(page, locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  if (!box) return;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
}

test('duration flow shows dial, end time, and reload persistence', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '時環' })).toBeVisible();
  await expect(page.getByRole('slider', { name: 'カウントダウン時間' })).toBeVisible();
  await expect(page.getByTestId('duration-end-time')).toContainText('終了予定');
  await expect(page.getByText('一巡 = 1時間')).toBeVisible();
  await expectNoDocumentScroll(page);

  await page.getByRole('button', { name: '開始' }).click();
  await expect(page.getByTestId('remaining-time')).toBeVisible();
  await expect(page.getByTestId('running-hourglass')).toBeVisible();
  await expect(page.getByTestId('timer-ratio')).toContainText('割');
  await expect(page.getByRole('progressbar', { name: /残り/ })).toBeVisible();
  await expectNoDocumentScroll(page);

  await page.reload();
  await expect(page.getByTestId('remaining-time')).toBeVisible();
  await expect(page.getByTestId('running-hourglass')).toBeVisible();
  await expect(page.getByTestId('timer-ratio')).toContainText('割');
  await expectNoDocumentScroll(page);
});

test('manifest exists and production app can render offline after first load', async ({ page, context }) => {
  await page.goto('/');
  const manifest = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifest).toBeTruthy();

  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('serviceWorker unsupported');
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '時環' })).toBeVisible();
  await context.setOffline(false);
});


test('setup, running, and completion states do not create document scroll on compact viewports', async ({ page }) => {
  for (const size of [
    { width: 430, height: 932 },
    { width: 375, height: 667 },
    { width: 667, height: 375 },
    { width: 320, height: 568 }
  ]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '時環' })).toBeVisible();
    await expectNoDocumentScroll(page);
    await expectActionableWithinViewport(page, page.getByRole('slider', { name: 'カウントダウン時間' }));
    await expectActionableWithinViewport(page, page.getByRole('button', { name: '開始' }));

    await page.getByRole('button', { name: '開始' }).click();
    await expect(page.getByTestId('remaining-time')).toBeVisible();
    await expectNoDocumentScroll(page);
    await expectActionableWithinViewport(page, page.getByRole('button', { name: 'リセット' }));

    await page.evaluate(() => {
      localStorage.setItem('tokiwa.activeTimer.v1', JSON.stringify({
        mode: 'duration',
        startedAt: Date.now() - 60_000,
        targetEndAt: Date.now() - 1_000,
        originalDurationMs: 59_000
      }));
    });
    await page.reload();
    await expect(page.getByTestId('completion-state')).toBeVisible();
    await expectNoDocumentScroll(page);
    await expectActionableWithinViewport(page, page.getByRole('button', { name: '閉じる' }));

    await page.evaluate(() => localStorage.clear());
  }
});

test('long running timer value stays inside narrow mobile viewports', async ({ page }) => {
  for (const size of [
    { width: 430, height: 932 },
    { width: 320, height: 568 }
  ]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.evaluate(() => {
      localStorage.setItem('tokiwa.activeTimer.v1', JSON.stringify({
        mode: 'duration',
        startedAt: Date.now() - 1_000,
        targetEndAt: Date.now() + (16 * 60 * 60 * 1000),
        originalDurationMs: 16 * 60 * 60 * 1000
      }));
    });
    await page.reload();
    await expect(page.getByTestId('remaining-time')).toContainText(/15:59|16:00/);
    await expect(page.getByTestId('timer-ratio')).toContainText(/割/);
    await expectNoDocumentScroll(page);
    await expectElementWithinViewport(page, page.getByTestId('remaining-time'));
    await expectActionableWithinViewport(page, page.getByRole('button', { name: 'リセット' }));
    await page.evaluate(() => localStorage.clear());
  }
});

test('reset requires a second confirmation tap', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto('/');
  await page.getByRole('button', { name: '開始' }).click();
  await expect(page.getByTestId('remaining-time')).toBeVisible();

  await page.getByRole('button', { name: 'リセット' }).click();
  await expect(page.getByTestId('remaining-time')).toBeVisible();
  await expect(page.getByText('リセットにはもう一度タップが必要です。')).not.toBeVisible();
  await expect(page.getByText('もう一度タップすると、このタイマーを止めて消去します。')).toBeVisible();
  await expect(page.getByRole('button', { name: 'リセット確定' })).toBeVisible();
  await expectNoDocumentScroll(page);
  await expectActionableWithinViewport(page, page.getByRole('button', { name: 'リセット確定' }));
  await expect(page.evaluate(() => localStorage.getItem('tokiwa.activeTimer.v1'))).resolves.toBeTruthy();

  await page.getByRole('button', { name: 'リセット確定' }).click();
  await expect(page.getByRole('button', { name: '開始' })).toBeVisible();
  await expect(page.evaluate(() => localStorage.getItem('tokiwa.activeTimer.v1'))).resolves.toBeNull();
  await expectNoDocumentScroll(page);
});

test('duration can reset to zero and restore a started duration from history', async ({ page }) => {
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto('/');

  await page.getByRole('button', { name: '開始' }).click();
  await expect(page.getByTestId('remaining-time')).toBeVisible();
  await page.getByRole('button', { name: 'リセット' }).click();
  await page.getByRole('button', { name: 'リセット確定' }).click();

  const historyChip = page.getByRole('button', { name: '復元 5:00' });
  await expect(historyChip).toBeVisible();
  await expectNoDocumentScroll(page);

  await page.getByRole('button', { name: '0に戻す' }).click();
  await expect(page.getByRole('slider', { name: 'カウントダウン時間' })).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByTestId('duration-end-time')).toContainText('時間を設定すると開始できます');
  await expect(page.getByRole('button', { name: '開始' })).toBeDisabled();
  await expectNoDocumentScroll(page);

  await historyChip.click();
  await expect(page.getByRole('slider', { name: 'カウントダウン時間' })).toHaveAttribute('aria-valuetext', '5:00');
  await expect(page.getByRole('button', { name: '開始' })).toBeEnabled();
  await expect(page.getByTestId('duration-end-time')).toContainText('終了予定');
  await expectNoDocumentScroll(page);
});

export type NotificationCapability =
  | { kind: 'unsupported'; reason: string }
  | { kind: 'permission-needed' }
  | { kind: 'denied' }
  | { kind: 'granted' };

export function getNotificationCapability(win: Window & typeof globalThis = window): NotificationCapability {
  if (!('Notification' in win)) return { kind: 'unsupported', reason: 'この端末では通知に対応していません。' };
  if (!('serviceWorker' in navigator)) return { kind: 'unsupported', reason: 'この端末ではサービスワーカーに対応していません。' };

  if (win.Notification.permission === 'granted') return { kind: 'granted' };
  if (win.Notification.permission === 'denied') return { kind: 'denied' };
  return { kind: 'permission-needed' };
}

export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  return window.Notification.requestPermission();
}

export async function showTimerNotification(title: string, body: string) {
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return false;
  if (window.Notification.permission !== 'granted') return false;

  const registration = await navigator.serviceWorker.ready;
  if (!registration.showNotification) return false;

  await registration.showNotification(title, {
    body,
    tag: 'tokiwa-complete',
    icon: '/pwa-192.svg',
    badge: '/pwa-192.svg'
  });
  return true;
}

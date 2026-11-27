export type NotificationTone = 'info' | 'success' | 'warning' | 'error';

export type NotificationItem = {
  id: string;
  message: string;
  tone: NotificationTone;
  timeoutMs?: number;
};

const listeners = new Set<(item: NotificationItem) => void>();

export function subscribeNotifications(listener: (item: NotificationItem) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notify(message: string, tone: NotificationTone = 'info', timeoutMs = 4500) {
  const item: NotificationItem = {
    id: crypto.randomUUID(),
    message,
    tone,
    timeoutMs,
  };
  listeners.forEach((listener) => listener(item));
}

export function notifyError(message: string) {
  notify(message, 'error');
}

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  NotificationItem,
  NotificationTone,
  notify,
  subscribeNotifications,
} from '../../shared/notifications/notificationCenter';

type NotificationContextValue = {
  notify: (message: string, tone?: NotificationTone, timeoutMs?: number) => void;
};

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<NotificationItem[]>([]);

  useEffect(() => {
    return subscribeNotifications((item) => {
      setItems((prev) => [...prev, item]);
      const timeoutMs = item.timeoutMs ?? 4500;
      window.setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== item.id));
      }, timeoutMs);
    });
  }, []);

  const value = useMemo(() => ({ notify }), []);

  return (
    <NotificationContext.Provider value={value}>
      {children}
      <div className="fixed top-4 right-4 z-[1000] flex w-[360px] max-w-[92vw] flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={`rounded border px-3 py-2 text-sm shadow-sm ${toneClass(item.tone)}`}
            role="status"
            aria-live="polite"
          >
            {item.message}
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

function toneClass(tone: NotificationTone) {
  switch (tone) {
    case 'success':
      return 'border-green-300 bg-green-50 text-green-800';
    case 'warning':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case 'error':
      return 'border-red-300 bg-red-50 text-red-800';
    default:
      return 'border-slate-300 bg-white text-slate-900';
  }
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('NotificationProvider missing');
  return ctx;
}

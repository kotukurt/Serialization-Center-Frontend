import { useEffect } from 'react';
import { eventBus } from './eventBus';

export function useRealtimeSubscription(topic: string, handler: (p: any) => void) {
  useEffect(() => eventBus.subscribe(topic, handler), [topic, handler]);
}

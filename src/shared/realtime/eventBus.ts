type Handler = (payload: any) => void;
const listeners = new Map<string, Set<Handler>>();
export const eventBus = {
  publish(topic: string, payload: any) {
    listeners.get(topic)?.forEach((h) => h(payload));
  },
  subscribe(topic: string, handler: Handler) {
    if (!listeners.has(topic)) listeners.set(topic, new Set());
    listeners.get(topic)!.add(handler);
    return () => listeners.get(topic)!.delete(handler);
  },
};

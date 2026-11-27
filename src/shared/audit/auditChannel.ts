type Listener = (available: boolean) => void;
const listeners = new Set<Listener>();
let state = true;

export const auditChannel = {
  subscribe(fn: Listener) {
    listeners.add(fn);
    fn(state);
    return () => listeners.delete(fn);
  },
  setAvailable(v: boolean) {
    state = v;
    listeners.forEach((fn) => fn(state));
  },
};

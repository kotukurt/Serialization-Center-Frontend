import { eventBus } from './eventBus';

export function startWs(tenantId: string, token: string) {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?tenant=${tenantId}&token=${token}`);
  ws.onmessage = (msg) => {
    const evt = JSON.parse(msg.data);
    eventBus.publish(evt.topic, evt.payload);
  };
  return () => ws.close();
}

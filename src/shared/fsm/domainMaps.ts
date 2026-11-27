import { FsmDefinition } from './fsmEngine';

export const domainMap: Record<string, FsmDefinition> = {
  shipment: {
    states: ['DRAFT', 'READY', 'SENT', 'ACK', 'FAILED'],
    transitions: {
      DRAFT: { submit: 'READY' },
      READY: { dispatch: 'SENT', fail: 'FAILED' },
      SENT: { ack: 'ACK', fail: 'FAILED' },
      FAILED: { requeue: 'READY' },
      ACK: {},
    },
  },
  commissioning: {
    states: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED'],
    transitions: {
      PENDING: { start: 'IN_PROGRESS' },
      IN_PROGRESS: { complete: 'COMPLETED', fail: 'FAILED' },
      FAILED: { restart: 'IN_PROGRESS' },
      COMPLETED: {},
    },
  },
  decommissioning: {
    states: ['PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED'],
    transitions: {
      PENDING: { start: 'IN_PROGRESS' },
      IN_PROGRESS: { complete: 'COMPLETED', fail: 'FAILED' },
      FAILED: { restart: 'IN_PROGRESS' },
      COMPLETED: {},
    },
  },
  serialPool: {
    states: ['OPEN', 'ALLOCATED', 'EXHAUSTED'],
    transitions: {
      OPEN: { allocate: 'ALLOCATED' },
      ALLOCATED: { exhaust: 'EXHAUSTED' },
      EXHAUSTED: {},
    },
  },
  l4Transmission: {
    states: ['PENDING', 'SENT', 'ACK', 'FAIL'],
    transitions: {
      PENDING: { send: 'SENT' },
      SENT: { ack: 'ACK', fail: 'FAIL' },
      FAIL: { retry: 'PENDING' },
      ACK: {},
    },
  },
  order: {
    states: ['CREATED', 'READY', 'SHIPPED', 'CLOSED'],
    transitions: {
      CREATED: { prepare: 'READY' },
      READY: { ship: 'SHIPPED' },
      SHIPPED: { close: 'CLOSED' },
      CLOSED: {},
    },
  },
};

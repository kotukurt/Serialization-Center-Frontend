import { setupWorker as baseSetupWorker } from 'msw/browser';
import { handlers } from './handlers';

export function setupWorker() {
  return baseSetupWorker(...handlers);
}

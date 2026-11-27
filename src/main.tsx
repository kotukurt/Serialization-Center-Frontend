import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { App } from './app/App';
import './styles.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 2, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});

async function start() {
  const useMsw = import.meta.env.VITE_USE_MSW === 'true';
  if (useMsw) {
    const { setupWorker } = await import('./api/msw/browser');
    const worker = setupWorker();
    try {
      await worker.start({
        serviceWorker: { url: '/mockServiceWorker.js' },
        onUnhandledRequest: 'bypass',
      });
      console.info('[msw] Mocking enabled');
    } catch (error) {
      console.error('[msw] Failed to start', error);
    }
  } else {
    console.info('[msw] Skipped (set VITE_USE_MSW=true to enable)');
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          registrations
            .filter((registration) => registration.active?.scriptURL?.includes('mockServiceWorker.js'))
            .map((registration) => registration.unregister())
        );
      } catch (error) {
        console.warn('[msw] Failed to unregister mock service worker', error);
      }
    }
  }

  ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
        <ReactQueryDevtools initialIsOpen={false} />
      </QueryClientProvider>
    </React.StrictMode>
  );
}

start();

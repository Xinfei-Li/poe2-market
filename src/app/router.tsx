import { createBrowserRouter } from 'react-router';
import { RouteError, RouteLoading, RouteNotFound } from './route-feedback';

const loadMarketDirectory = async () => ({
  Component: (await import('../pages/MarketDirectory')).default,
});

export const router = createBrowserRouter([
  {
    ErrorBoundary: RouteError,
    HydrateFallback: RouteLoading,
    children: [
      { path: '/', lazy: loadMarketDirectory },
      { path: '/market', lazy: loadMarketDirectory },
      { path: '/market/index.html', lazy: loadMarketDirectory },
      {
        path: '/market/editor',
        lazy: async () => ({ Component: (await import('../pages/MarketEditor')).default }),
      },
      { path: '*', Component: RouteNotFound },
    ],
  },
]);

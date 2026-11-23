import React, { type ReactElement, type ReactNode } from 'react';
import { render, type RenderOptions } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { ThemeProvider, type ResolvedScheme } from '@/theme';

/**
 * Renders a component inside the providers it expects.
 *
 * `scheme` pins light or dark so a test can assert on either theme
 * without depending on the host's appearance setting.
 */
export async function renderWithProviders(
  ui: ReactElement,
  options: RenderOptions & { scheme?: ResolvedScheme } = {},
) {
  const { scheme = 'light', ...rest } = options;

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 47, left: 0, right: 0, bottom: 34 },
        }}
      >
        <QueryClientProvider client={queryClient}>
          <ThemeProvider forcedScheme={scheme}>{children}</ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    );
  }

  // RNTL v14's `render` is ASYNC — it returns a promise, not the query
  // object. Awaiting it is required; forgetting to leaves you with a
  // promise whose `getByText` is undefined.
  const view = await render(ui, { wrapper: Wrapper, ...rest });
  return Object.assign(view, { queryClient });
}

export * from '@testing-library/react-native';

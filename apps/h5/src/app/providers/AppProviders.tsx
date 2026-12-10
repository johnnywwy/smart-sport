import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { BrowserRouter } from "react-router";
import { ApiEffects } from "./ApiEffects";
import { SessionBootstrap } from "./session-bootstrap/SessionBootstrap";

type AppProvidersProps = { children: ReactNode };

export function AppProviders({ children }: AppProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: false },
          mutations: { retry: false },
        },
      }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename="/h5">
        <ApiEffects />
        <SessionBootstrap>{children}</SessionBootstrap>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

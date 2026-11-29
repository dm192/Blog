import * as React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DeyloomProvider, TooltipProvider } from "@deyloom/react";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@deyloom/react/styles.css";
import "./styles/theme.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/pages.css";
import "./styles/article.css";
import "./styles/prose.css";
import "./styles/admin.css";
import "./styles/cinematic.css";
import "./styles/motion-extra.css";
import "./styles/poll.css";
import { App } from "./App";
import { AppErrorBoundary } from "./components/ui/ErrorBoundary";
import { MotionPreferenceProvider, useMotionPreference } from "./cinematic/motion-preference";

function MotionAwareDeyloomProvider({ children }: { children: React.ReactNode }) {
  const { reduceMotion } = useMotionPreference();
  return (
    <DeyloomProvider
      defaultTheme="dark"
      storageKey="malsa-theme"
      reducedMotion={reduceMotion ? "always" : "user"}
    >
      {children}
    </DeyloomProvider>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root container");

createRoot(container).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <MotionPreferenceProvider>
          <MotionAwareDeyloomProvider>
            <TooltipProvider delayDuration={260}>
              <App />
            </TooltipProvider>
          </MotionAwareDeyloomProvider>
        </MotionPreferenceProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  </React.StrictMode>,
);

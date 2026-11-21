import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { qk } from "../lib/hooks";
import { preloadPublicRoutes } from "../lib/prefetch-routes";

export interface IntroPrefetchState {
  /** 0…1 */
  progress: number;
  done: boolean;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

const TASK_COUNT = 5;

/**
 * Real work behind the cinematic boot screen: fonts, the homepage's queries and
 * the lazy public route modules. Progress is honest but the intro never blocks
 * longer than its maximum duration.
 */
export function useIntroPrefetch(enabled: boolean): IntroPrefetchState {
  const queryClient = useQueryClient();
  const [completed, setCompleted] = useState(enabled ? 0 : TASK_COUNT);
  const [done, setDone] = useState(!enabled);

  useEffect(() => {
    if (!enabled) {
      setCompleted(TASK_COUNT);
      setDone(true);
      return;
    }

    let cancelled = false;
    let finished = 0;
    setCompleted(0);
    setDone(false);

    const settle = () => {
      if (cancelled) return;
      finished += 1;
      setCompleted(finished);
      if (finished >= TASK_COUNT) setDone(true);
    };

    const fontsPromise =
      typeof document !== "undefined" && "fonts" in document
        ? withTimeout(document.fonts.ready, 2800)
        : Promise.resolve(null);

    const jobs: Promise<unknown>[] = [
      fontsPromise,
      queryClient.prefetchQuery({
        queryKey: qk.site,
        queryFn: async () => (await api.site()).data,
        staleTime: 120_000,
      }),
      queryClient.prefetchQuery({
        queryKey: qk.posts({ pageSize: 7 }),
        queryFn: () => api.posts({ pageSize: 7 }),
        staleTime: 30_000,
      }),
      queryClient.prefetchQuery({
        queryKey: qk.tags,
        queryFn: async () => (await api.tags()).data,
        staleTime: 120_000,
      }),
      preloadPublicRoutes(),
    ];

    for (const job of jobs) {
      void job.finally(settle);
    }

    return () => {
      cancelled = true;
    };
  }, [enabled, queryClient]);

  return {
    progress: enabled ? Math.min(1, completed / TASK_COUNT) : 1,
    done: enabled ? done : true,
  };
}

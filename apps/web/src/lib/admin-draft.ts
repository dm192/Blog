import { useCallback, useEffect, useRef, useState } from "react";

const PREFIX = "malsa:admin-draft:";
export const NEW_POST_DRAFT_KEY = `${PREFIX}new`;

export interface StoredAdminDraft<T> {
  version: 1;
  savedAt: string;
  form: T;
}

export function adminDraftKey(postId: number | undefined): string {
  return postId ? `${PREFIX}${postId}` : NEW_POST_DRAFT_KEY;
}

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readAdminDraft<T>(key: string): StoredAdminDraft<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAdminDraft<T>;
    if (parsed?.version !== 1 || typeof parsed.savedAt !== "string" || !parsed.form) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearAdminDraft(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    /* localStorage unavailable */
  }
}

/**
 * Debounced localStorage backup for the post editor. It deliberately never
 * writes to the server; the server stays the source of truth until the author
 * manually saves.
 */
export function useAdminDraftBackup<T>(args: {
  draftKey: string;
  value: T;
  enabled: boolean;
  delay?: number;
}): { savedAt: string | null; clear: () => void } {
  const { draftKey, value, enabled, delay = 1200 } = args;
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const latest = useRef(value);
  latest.current = value;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const writeNow = useCallback(() => {
    if (!enabledRef.current) return;
    const store = storage();
    if (!store) return;
    try {
      const next: StoredAdminDraft<T> = {
        version: 1,
        savedAt: new Date().toISOString(),
        form: latest.current,
      };
      store.setItem(draftKey, JSON.stringify(next));
      setSavedAt(next.savedAt);
    } catch {
      /* quota or private mode: keep editing without interruption */
    }
  }, [draftKey]);

  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(writeNow, delay);
    const onHide = () => writeNow();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [delay, enabled, writeNow, value]);

  const clear = useCallback(() => {
    clearAdminDraft(draftKey);
    setSavedAt(null);
  }, [draftKey]);

  return { savedAt, clear };
}

export function serializeDraftForm(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

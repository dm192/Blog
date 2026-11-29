import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@deyloom/react";
import { useCallback } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";

interface UseUnsavedChangesOptions {
  when: boolean;
  message?: string;
  /** Returning true allows this navigation without prompting. */
  allowNavigation?: (nextPathname: string, currentPathname: string) => boolean;
}

/**
 * Blocks in-app navigation and browser unload while a form has unsaved edits.
 * Render `dialog` near the form; `when` should already exclude active saves.
 */
export function useUnsavedChanges({
  when,
  message = "有未保存的修改。离开后这些内容会丢失。",
  allowNavigation,
}: UseUnsavedChangesOptions) {
  const shouldBlock = useCallback(
    ({ currentLocation, nextLocation }: {
      currentLocation: { pathname: string };
      nextLocation: { pathname: string };
    }) => {
      if (!when) return false;
      if (allowNavigation?.(nextLocation.pathname, currentLocation.pathname)) return false;
      return nextLocation.pathname !== currentLocation.pathname;
    },
    [when, allowNavigation],
  );

  const blocker = useBlocker(shouldBlock);
  useBeforeUnload(
    useCallback(
      (event) => {
        if (!when) return;
        event.preventDefault();
        event.returnValue = "";
      },
      [when],
    ),
  );

  const dialog = (
    <AlertDialog
      open={blocker.state === "blocked"}
      onOpenChange={(open) => {
        if (!open && blocker.state === "blocked") blocker.reset();
      }}
    >
      <AlertDialogContent>
        <AlertDialogTitle>还有未保存的修改</AlertDialogTitle>
        <AlertDialogDescription>{message}</AlertDialogDescription>
        <AlertDialogCancel>继续编辑</AlertDialogCancel>
        <AlertDialogAction
          onClick={() => {
            if (blocker.state === "blocked") blocker.proceed();
          }}
        >
          离开并放弃修改
        </AlertDialogAction>
      </AlertDialogContent>
    </AlertDialog>
  );

  return { blocker, dialog };
}

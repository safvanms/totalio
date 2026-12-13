import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";

/** Online / offline, from NetInfo (via React Query's onlineManager). */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
}

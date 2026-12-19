"use client";

import * as React from "react";

const emptySubscribe = () => () => {};

/**
 * Hydration-safe client detection using React's useSyncExternalStore
 * without triggering synchronous setState inside an effect.
 */
export function useIsClient(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

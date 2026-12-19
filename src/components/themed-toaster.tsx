"use client";

import { useTheme } from "next-themes";
import { Toaster } from "sonner";

export function ThemedToaster() {
  const { resolvedTheme } = useTheme();
  const toasterTheme = resolvedTheme === "dark" ? "dark" : "light";

  return <Toaster theme={toasterTheme} position="bottom-right" richColors closeButton />;
}

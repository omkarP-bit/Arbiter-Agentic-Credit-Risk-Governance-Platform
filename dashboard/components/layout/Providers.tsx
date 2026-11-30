"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "@/lib/theme-context";
import { ModeProvider } from "@/lib/mode-context";
import { MobileNavProvider } from "@/lib/mobile-nav-context";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ModeProvider>
        <MobileNavProvider>{children}</MobileNavProvider>
      </ModeProvider>
    </ThemeProvider>
  );
}

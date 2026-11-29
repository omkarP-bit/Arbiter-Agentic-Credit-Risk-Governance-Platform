"use client";

import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";

type Theme = "light" | "dark";

interface ThemeContextType {
  theme: Theme;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextType>({ theme: "dark", toggle: () => {} });
const THEME_KEY = "arbiter-theme";
const THEME_CHANGE = "arbiter-theme-change";
let sessionTheme: Theme | null = null;

function readTheme(): Theme {
  if (sessionTheme !== null) return sessionTheme;
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // localStorage unavailable
  }
  return "dark";
}

function subscribe(callback: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_KEY) return;
    sessionTheme = null;
    callback();
  };

  window.addEventListener(THEME_CHANGE, callback);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(THEME_CHANGE, callback);
    window.removeEventListener("storage", handleStorage);
  };
}

const serverTheme = (): Theme => "dark";

function toggle() {
  const nextTheme = readTheme() === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
    sessionTheme = null;
  } catch {
    sessionTheme = nextTheme;
  }
  window.dispatchEvent(new Event(THEME_CHANGE));
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, readTheme, serverTheme);

  useEffect(() => {
    // The first effect can still see the hydration snapshot in `theme`.
    document.documentElement.setAttribute("data-theme", readTheme());
  }, [theme]);

  return <ThemeContext.Provider value={{ theme, toggle }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

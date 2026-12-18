"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
// Theme toggle:
// The html dark class decides light/dark (dual themes at token level); the choice is stored in localStorage["designseek-theme"].
// layout has an anti-flash inline script with the same key that restores the class before hydration; this component only toggles.
const THEME_KEY = "designseek-theme";

export function ThemeToggle() {
  const [dark, setDark] = React.useState(false);

  React.useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      // Silently degrade when localStorage is unavailable (e.g. private mode): session-only
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="side-row inline-flex items-center justify-center rounded-md p-1.5 text-muted-foreground hover:text-foreground"
      title={dark ? "切换到浅色" : "切换到深色"}
      aria-label={dark ? "切换到浅色主题" : "切换到深色主题"}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

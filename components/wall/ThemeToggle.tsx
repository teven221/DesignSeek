"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
// 主题切换（ui-refinements-1 task 2.1）：
// html 的 dark class 决定深/浅色（token 层双主题）；选择存 localStorage["desginseek-theme"]。
// layout 里有同 key 的防闪烁内联脚本，hydration 前先行恢复 class，本组件只负责切换。
const THEME_KEY = "desginseek-theme";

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
      // 隐私模式等 localStorage 不可用时静默降级：仅本次会话生效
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

import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DesginSeek",
  description: "私有化部署的设计灵感可视化检索站",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // 浅色（站酷风）为默认主题（zcool-light-redesign）；theme 脚本按 localStorage 记忆可切回暗色
    <html
      lang="zh-CN"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased">
        {/* 主题防闪烁：hydration 前按 localStorage 恢复 dark class（ThemeToggle 同 key） */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              'try{if(localStorage.getItem("desginseek-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}',
          }}
        />
        {children}
      </body>
    </html>
  );
}

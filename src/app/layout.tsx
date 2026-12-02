import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "写书程序 · 成书工作台",
  description: "以结构与素材为骨架的长篇非虚构写作工作台。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}

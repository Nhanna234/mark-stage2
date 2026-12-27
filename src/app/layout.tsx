import type { Metadata } from "next";
import "./globals.css";

// System font stack: no runtime or build-time fetch from Google Fonts, so the
// build works offline and behind restricted networks.
export const metadata: Metadata = {
  title: "Mark Stage 2",
  description: "Indian stock market Minervini Trend Template screener and backtester",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-950 text-zinc-100 font-sans">
        {children}
      </body>
    </html>
  );
}

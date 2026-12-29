import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ConvexClientProvider } from "@/components/convex-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { siteAddress } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: siteAddress ? new URL(siteAddress) : undefined,
  applicationName: "Orbit",
  title: { default: "Orbit", template: "%s · Orbit" },
  description:
    "An assistant for your email, calendar and follow-ups. It asks before anything is sent.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ececef",
};

/** Applies a stored theme before first paint, so it never flashes the wrong one. */
const themeScript = `(function(){try{if(localStorage.getItem("orbit-theme")==="dark"){document.documentElement.dataset.theme="dark";}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${GeistSans.variable} ${GeistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ConvexClientProvider>
          <ThemeProvider>{children}</ThemeProvider>
        </ConvexClientProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import { Archivo, Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { SmoothScroll } from "@/components/SmoothScroll";
import "lenis/dist/lenis.css";
import "./globals.css";
import "./landing.css";
import "./report.css";
import "./live.css";
import "./launch.css";

// next/font downloads these at build time and serves them from our own domain; the browser never calls Google.
const display = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});
const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  // Link previews (proof cards) need absolute image URLs. On the server, set HEXTRACE_SITE_URL to the real domain.
  metadataBase: new URL(process.env.HEXTRACE_SITE_URL ?? "http://localhost:4600"),
  title: "HEXTRACE — Inspection reports for Ethereum launches",
  description:
    "HEXTRACE reads every new Uniswap pool and CCA auction on Ethereum, simulates the sell, and pins each fact to a block anyone can re-check.",
};

export const viewport: Viewport = { themeColor: "#0b0c0d" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <SmoothScroll />
        {children}
      </body>
    </html>
  );
}

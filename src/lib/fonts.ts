import { Noto_Sans_Georgian, Noto_Serif_Georgian } from "next/font/google";

/**
 * The shop's two faces, defined once.
 *
 * They used to live in `app/layout.tsx`, which was the only root layout. Since
 * the language moved into the path (2026-11-19) there are three documents that
 * each need them — the storefront at `app/[lang]/layout.tsx`, the owner's panel
 * at `app/admin/layout.tsx`, and the global 404 — and `next/font` must be
 * called at module scope, so the call belongs in a module all three import.
 *
 * Declared once for one more reason: `next/font` fingerprints and self-hosts
 * each family it is asked for, so calling it twice with the same arguments
 * would put two copies of the same font files in the build.
 */
export const sans = Noto_Sans_Georgian({
  subsets: ["georgian", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-noto-sans-ka",
  display: "swap",
});

export const serif = Noto_Serif_Georgian({
  subsets: ["georgian", "latin"],
  weight: ["200", "300", "400"],
  variable: "--font-noto-serif-ka",
  display: "swap",
});

/** What both documents put on `<html>`; the body font is set in each layout. */
export const FONT_VARIABLES = `${sans.variable} ${serif.variable}`;

export const BODY_FONT = "var(--font-noto-sans-ka), var(--font-sans)";

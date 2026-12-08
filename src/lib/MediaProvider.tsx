"use client";

import { useRef } from "react";
import { setActiveMedia, type MediaOverrides } from "@/lib/media";

/**
 * Hands the owner's replaced photographs to the client bundle.
 *
 * Same seam as `BusinessDataProvider`: the server and the browser run
 * separate module instances, so each is primed once, during the first render
 * and before any child asks for a picture. Without it the home page's
 * client-side banners would draw the original while the server had already
 * drawn the replacement.
 */
export function MediaProvider({
  overrides,
  children,
}: {
  overrides: MediaOverrides | null;
  children: React.ReactNode;
}) {
  const primed = useRef(false);
  if (!primed.current) {
    setActiveMedia(overrides);
    primed.current = true;
  }
  return <>{children}</>;
}

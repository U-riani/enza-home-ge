"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useLocale } from "@/lib/LocaleProvider";
import { withLocale } from "@/lib/locale";

/**
 * A link that stays in the language the visitor is reading.
 *
 * 🔴 THIS IS WHY THE LANGUAGE SWITCH DOES NOT LEAK. The shop writes 157
 * site-relative addresses — in components, and in the navigation, footer and
 * help DATA files — as `/products/soft`, `/p/netha-1036660`, `/cart`. Rewriting
 * all 157 to carry a language would be 157 chances to miss one, and a missed
 * one takes an English visitor back to the Georgian shop mid-journey.
 *
 * So the addresses stay as they are and the prefix is added here, once, at
 * render time. `withLocale` is idempotent and leaves alone anything that is
 * not a page of the shop — `/api/…`, `/admin`, `/auth/callback`, `#anchor`,
 * `mailto:`, an external `https://…` and the files at the root
 * (`robots.txt`, `sitemap.xml`, `icon.png`).
 *
 * `tests/locale-links.sh` holds the storefront to it: nothing under the site
 * may import `next/link` directly.
 */
export function LocaleLink({ href, ...rest }: ComponentProps<typeof Link>) {
  const locale = useLocale();
  return <Link href={typeof href === "string" ? withLocale(locale, href) : href} {...rest} />;
}

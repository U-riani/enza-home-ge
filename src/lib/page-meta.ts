import type { Metadata } from "next";
import { currentLocale, serverT } from "@/lib/locale-server";
import { pageMeta, type ShareInput } from "@/lib/share";

/**
 * A page's metadata in the language that page is being rendered in.
 *
 * Two shapes, because the pages come in two shapes:
 *
 *   · a page whose metadata is the same every time (`/about`, `/blog`) used
 *     to write `export const metadata = pageMeta({…})`. A constant cannot
 *     await the language, so it becomes
 *     `export const generateMetadata = metaFor({…})` — one line, same object;
 *   · a page that builds its metadata from its own params (a product, a
 *     category) already has an async `generateMetadata`, and calls
 *     `await localeMeta({…})` in place of `pageMeta({…})`.
 *
 * The rule itself — the prefixed canonical, the `hreflang` pair, the card's
 * locale — lives in `lib/share.ts`, which is pure and tested. This module
 * only supplies the answer to „which language is this".
 */
export async function localeMeta(input: ShareInput): Promise<Metadata> {
  /**
   * The title and the description are translated HERE rather than at each of
   * the twenty call sites: a page's metadata is a module constant in half of
   * them (`export const generateMetadata = metaFor({…})`), and a constant
   * cannot await a translator. The dictionary is keyed by the Georgian, so
   * passing the Georgian through is all a page has to do.
   */
  const t = await serverT();
  return pageMeta({
    ...input,
    title: t(input.title),
    ...(input.description ? { description: t(input.description) } : {}),
  }, await currentLocale());
}

export function metaFor(input: ShareInput): () => Promise<Metadata> {
  return () => localeMeta(input);
}

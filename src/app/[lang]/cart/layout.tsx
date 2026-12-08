import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { localeMeta } from "@/lib/page-meta";

/**
 * A basket is one person's, not a page to find or share: it carries its own
 * title so the browser tab is not the home page's, and it is kept out of
 * search the same way `robots.ts` keeps it out of a crawl.
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await serverT();
  return {
    ...(await localeMeta({ title: "კალათა", path: "/cart" })),
    robots: { index: false, follow: true },
  };
}

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return children;
}

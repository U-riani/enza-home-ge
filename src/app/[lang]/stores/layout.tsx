import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";

/**
 * The shops page is a client component, so its metadata lives here.
 *
 * Without it the page inherited the root card and told search engines — and
 * anyone who shared the link — that it was the home page: the same title, and
 * an `og:url` pointing at `/`.
 */
export const generateMetadata = metaFor({
  title: "მაღაზიები — მისამართები და სამუშაო საათები",
  description:
    "ენზა ჰოუმის სალონები საქართველოში: მისამართი, ტელეფონი და სამუშაო საათები თითოეულ მაღაზიაზე.",
  path: "/stores",
});

export default function StoresLayout({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { metaFor } from "@/lib/page-meta";

/** Client page; see `stores/layout.tsx` for why the metadata sits here. */
export const generateMetadata = metaFor({
  title: "კონტაქტი",
  description:
    "დაგვიკავშირდით — ენზა ჰოუმის ცხელი ხაზი, ელფოსტა და სალონების მისამართები საქართველოში.",
  path: "/contact",
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}

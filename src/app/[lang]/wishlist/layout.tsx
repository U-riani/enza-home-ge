import type { Metadata } from "next";
import { serverT } from "@/lib/locale-server";
import { localeMeta } from "@/lib/page-meta";

/** One person's list; see `cart/layout.tsx`. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await serverT();
  return {
    ...(await localeMeta({ title: "რჩეულები", path: "/wishlist" })),
    robots: { index: false, follow: true },
  };
}

export default function WishlistLayout({ children }: { children: React.ReactNode }) {
  return children;
}

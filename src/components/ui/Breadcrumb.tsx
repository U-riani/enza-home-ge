"use client";

/**
 * 🔴 A CLIENT COMPONENT ON PURPOSE (2026-11-20). The cart and the wishlist are
 * client pages and both render a breadcrumb, so this module is part of the
 * client graph whatever it says — and `serverT()` imports `next/root-params`,
 * which the client build refuses outright („Export lang doesn't exist in
 * target module"). It reads the language from the provider instead, which is
 * the seam that works in both trees.
 */
import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useT } from "@/lib/LocaleProvider";
import { ChevronRight } from "./Icons";

export function Breadcrumb({ trail }: { trail: { label: string; href?: string }[] }) {
  const t = useT();
  return (
    <nav aria-label={t("ნავიგაციის ბილიკი")}>
      <ol className="flex flex-wrap items-center gap-1 py-4 text-[12px] font-light text-[#333]">
        <li>
          <Link href="/" className="hover:text-black">{t("მთავარი")}</Link>
        </li>
        {trail.map((step, i) => (
          <li key={i} className="flex items-center gap-1">
            <ChevronRight size={12} className="text-black/55" />
            {step.href && i < trail.length - 1 ? (
              <Link href={step.href} className="hover:text-black">{t(step.label)}</Link>
            ) : (
              <span className="text-black">{t(step.label)}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

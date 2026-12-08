"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/LocaleProvider";
import { ArrowUpIcon } from "./Icons";

export function ScrollToTop() {
  const t = useT();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 900);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!show) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label={t("გვერდის დასაწყისში დაბრუნება")}
      className="fixed bottom-6 right-5 z-40 flex h-11 w-11 items-center justify-center border border-line-strong bg-white shadow-[0_2px_10px_rgba(0,0,0,0.1)] transition-colors hover:bg-black hover:text-white"
    >
      <ArrowUpIcon size={18} />
    </button>
  );
}

"use client";

import { LocaleLink as Link } from "@/components/ui/LocaleLink";
import { useEffect, useState } from "react";
import { ANNOUNCEMENTS } from "@/data/navigation";
import { useT } from "@/lib/LocaleProvider";

/**
 * Rotating promo strip above the header — 40px tall, brand blue, centred
 * 11px text with wide tracking, exactly as on the reference.
 */
export function AnnouncementBar() {
  const t = useT();
  const [i, setI] = useState(0);

  useEffect(() => {
    if (ANNOUNCEMENTS.length < 2) return;
    const t = setInterval(() => setI((n) => (n + 1) % ANNOUNCEMENTS.length), 5000);
    return () => clearInterval(t);
  }, []);

  const item = ANNOUNCEMENTS[i];

  // the deeper blue: white text on #2487c1 is 3.95:1, on this one 4.52:1
  return (
    <div className="bg-enza-blue-deep">
      <Link
        href={item.href}
        className="flex min-h-10 items-center justify-center px-4 py-1 text-center"
      >
        <p
          key={i}
          className="eh-fade-in text-[10px] leading-[16px] tracking-[0.08em] text-white sm:text-[11px] sm:leading-[22px] sm:tracking-[0.1em]"
        >
          {t(item.text)}
        </p>
      </Link>
    </div>
  );
}

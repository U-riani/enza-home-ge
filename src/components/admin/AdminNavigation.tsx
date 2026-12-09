"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { activeAdminHref, type AdminNavGroup } from "@/lib/admin-navigation";

type GroupId = AdminNavGroup["id"];

/** A disclosure navigation: ordinary buttons and links, not a modal menu. */
export function AdminNavigation({ groups }: { groups: AdminNavGroup[] }) {
  const pathname = usePathname();
  const activeHref = activeAdminHref(pathname, groups);
  const navRef = useRef<HTMLElement>(null);
  const triggerRefs = useRef<Partial<Record<GroupId, HTMLButtonElement | null>>>({});
  const [open, setOpen] = useState<GroupId | null>(null);
  const opened = groups.some((group) => group.id === open) ? open : null;

  // Also close on browser back/forward and navigation outside this component.
  useEffect(() => { setOpen(null); }, [pathname]);

  useEffect(() => {
    if (!opened) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !navRef.current?.contains(event.target)) {
        setOpen(null);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(null);
      if (opened) triggerRefs.current[opened]?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [opened]);

  return (
    <nav
      ref={navRef}
      aria-label="ადმინ-პანელის ნავიგაცია"
      className="relative flex flex-wrap items-center gap-x-1 gap-y-1 py-2 sm:gap-x-2"
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(null);
        }
      }}
    >
      {groups.map((group) => {
        const expanded = opened === group.id;
        const active = group.links.some((link) => link.href === activeHref);
        const panelId = "admin-nav-" + group.id;
        return (
          <div key={group.id} className="lg:relative">
            <button
              type="button"
              ref={(node) => { triggerRefs.current[group.id] = node; }}
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setOpen((current) => current === group.id ? null : group.id)}
              className={
                "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-md px-3 text-[13px] font-medium transition-colors " +
                (expanded || active
                  ? "bg-[#edf1f6] text-[#13406e]"
                  : "text-black/80 hover:bg-surface hover:text-black")
              }
            >
              {group.label}
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none"
                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
                className={"shrink-0 transition-transform duration-150 " + (expanded ? "rotate-180" : "")}>
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>

            <ul
              id={panelId}
              hidden={!expanded}
              className="absolute inset-x-0 top-full z-30 mt-1 max-h-[60vh] overflow-y-auto rounded-lg border border-line-strong bg-white p-1.5 shadow-lg lg:left-0 lg:right-auto lg:w-max lg:min-w-[220px] lg:max-w-[300px]"
            >
              {group.links.map((link) => {
                const current = link.href === activeHref;
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={current ? "page" : undefined}
                      onClick={() => setOpen(null)}
                      className={
                        "flex min-h-10 items-center justify-between gap-4 rounded-md px-3 py-2 text-[13px] leading-5 transition-colors " +
                        (current
                          ? "bg-[#edf1f6] font-medium text-[#13406e]"
                          : "text-black/80 hover:bg-surface hover:text-black")
                      }
                    >
                      <span>{link.label}</span>
                      {current && (
                        <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none"
                          stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                          className="shrink-0">
                          <path d="m5 12 4 4L19 6" />
                        </svg>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

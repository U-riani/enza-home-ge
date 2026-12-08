"use client";

import { useEffect, useRef } from "react";

/**
 * Keyboard behaviour every overlay on this site owes its user.
 *
 * MEASURED on the live site before writing this: the search overlay opened,
 * took focus — and then Tab walked straight out of it into the page behind,
 * which the overlay covers. Closing it left focus on `<body>`, so a keyboard
 * user who pressed Escape had to tab from the top of the document back to
 * where they were. The drawer, the mobile menu, the filter sheet and the
 * checkout dialog each solved a different part of this, or none of it.
 *
 * One hook, so an overlay cannot be half-accessible:
 *
 *   · focus moves INTO the panel when it opens;
 *   · Tab and Shift+Tab stay inside while it is open;
 *   · Escape closes it;
 *   · focus returns to whatever opened it.
 *
 * The element it returns must also carry `role="dialog"`, `aria-modal="true"`
 * and a name — those are markup, not behaviour, so they stay in the JSX
 * where they can be read.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]),' +
  ' textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialog<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose: () => void,
) {
  const panel = useRef<T>(null);
  /**
   * Who had focus before this opened.
   *
   * Captured during RENDER, not in the effect: a dialog's own effects run
   * first (the search overlay focuses its input), so by the time this hook's
   * effect ran, `document.activeElement` was already the input INSIDE the
   * dialog — and restoring it after close put focus on an element that no
   * longer existed, which the browser answers with `<body>`. Measured on the
   * live page; the symptom was a keyboard user landing at the top of the
   * document every time they pressed Escape.
   */
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) opener.current = document.activeElement as HTMLElement | null;
  wasOpen.current = open;

  // kept in a ref so a new function identity on every render does not tear
  // the listener down and put focus back while the dialog is still open
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const node = panel.current;
    const previously = opener.current;

    const inside = () =>
      [...(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    (inside()[0] ?? node)?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
        return;
      }
      if (event.key !== "Tab" || !node) return;
      const list = inside();
      if (list.length === 0) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement;
      const outside = !node.contains(active);
      if (event.shiftKey ? active === first || outside : active === last || outside) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };

    // capture, so a child that stops propagation cannot swallow Escape
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      /**
       * Back where they were, not to the top of the document — and on a
       * TIMER, not synchronously: React removes the dialog's nodes around
       * this cleanup and the browser then moves focus to `<body>`, undoing a
       * synchronous restore a moment later. A timer rather than
       * `requestAnimationFrame`, which does not run at all in a page that is
       * not painting (measured in a background tab, where the restore then
       * silently never happened). The element is checked for still being in
       * the page: what opened a dialog is sometimes replaced by what it did.
       */
      setTimeout(() => {
        if (previously?.isConnected) previously.focus();
      }, 0);
    };
  }, [open]);

  return panel;
}

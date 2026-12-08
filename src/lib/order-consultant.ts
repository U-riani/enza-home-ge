import { type OrderStatus } from "@/lib/order-types";

/**
 * WHEN A STATUS SAVE MAY GO THROUGH — the owner's consultant rule, 2026-11-13.
 *
 * Pure, and in its own file, for two reasons.
 *
 * 1. It was four clauses inside a `disabled={…}` on the order card. A button
 *    that is disabled for the wrong reason is a screen that cannot be used
 *    and says nothing about why, and nothing there was testable.
 * 2. The same rule is enforced in the database (`set_order_status`, migration
 *    0032) and has to be stated the same way here, or the screen offers a save
 *    the database then refuses — which reads as a broken panel rather than as
 *    a missing field.
 *
 * It returns the REASON a save is blocked, so the screen can print it instead
 * of leaving a dead button. `null` means go ahead.
 */

export type OrderSaveState = {
  /** how many active staff the panel can offer; 0 = no accounts exist yet */
  consultants: number;
  /** the consultant chosen on screen */
  consultant: string;
  /** the consultant already recorded on the order */
  currentConsultant: string | null;
  status: OrderStatus;
  currentStatus: OrderStatus;
  reason: string;
};

export const SAVE_BLOCKED = {
  NOTHING_CHANGED: "ცვლილება არ არის.",
  /**
   * The condition is migration 0020's bootstrap rule: with no staff accounts
   * there is nobody to choose, so the field is not required and the panel
   * keeps working exactly as it did before accounts existed.
   */
  NO_CONSULTANT: "მონიშნეთ კონსულტანტი.",
  NO_REASON: "გაუქმებისთვის მიზეზი სავალდებულოა.",
} as const;

export function orderSaveBlock(s: OrderSaveState): string | null {
  const chosen = s.consultant.trim();
  const movingStatus = s.status !== s.currentStatus;
  const changingConsultant = chosen !== (s.currentConsultant ?? "");

  if (!movingStatus && !changingConsultant) return SAVE_BLOCKED.NOTHING_CHANGED;

  // a status move has to say whose order it is — but only once there is
  // somebody to name
  if (movingStatus && s.consultants > 0 && !chosen) return SAVE_BLOCKED.NO_CONSULTANT;

  if (s.status === "CANCELLED" && movingStatus && s.reason.trim().length < 3) {
    return SAVE_BLOCKED.NO_REASON;
  }
  return null;
}

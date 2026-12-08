import {
  SAVE_BLOCKED, orderSaveBlock, type OrderSaveState,
} from "@/lib/order-consultant";

/**
 * The consultant rule on an order (owner's request, 2026-11-13).
 *
 * What is being protected: a status move must name the consultant responsible
 * for the order — but only once there are staff accounts to choose from, or
 * the panel would refuse every status change on a shop that has not created
 * its first account yet. That second half is the one a test is for; it is the
 * clause that would be dropped in a refactor and would lock the panel.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const base: OrderSaveState = {
  consultants: 3,
  consultant: "",
  currentConsultant: null,
  status: "NEW",
  currentStatus: "NEW",
  reason: "",
};
const state = (over: Partial<OrderSaveState>) => orderSaveBlock({ ...base, ...over });

// ---- nothing to save -------------------------------------------------
check("an untouched card cannot be saved", state({}), SAVE_BLOCKED.NOTHING_CHANGED);
check("re-picking the consultant already on the order changes nothing",
  state({ consultant: "nino@enzahome.ge", currentConsultant: "nino@enzahome.ge" }),
  SAVE_BLOCKED.NOTHING_CHANGED);

// ---- the rule itself -------------------------------------------------
check("a status move with no consultant is refused",
  state({ status: "READY_FOR_APEX" }), SAVE_BLOCKED.NO_CONSULTANT);
check("a status move with a consultant goes through",
  state({ status: "READY_FOR_APEX", consultant: "nino@enzahome.ge" }), null);
check("a status move on an order that already has one goes through",
  state({ status: "READY_FOR_APEX", consultant: "nino@enzahome.ge",
          currentConsultant: "nino@enzahome.ge" }), null);
check("whitespace is not a consultant",
  state({ status: "READY_FOR_APEX", consultant: "   " }), SAVE_BLOCKED.NO_CONSULTANT);

// 🔴 the clause that must not be lost: before the first staff account exists
// there is nobody to pick, and the panel has to keep working
check("with no accounts yet a status move needs no consultant",
  state({ consultants: 0, status: "READY_FOR_APEX" }), null);
check("with no accounts yet cancelling still needs its reason",
  state({ consultants: 0, status: "CANCELLED" }), SAVE_BLOCKED.NO_REASON);

// ---- handing an order over ------------------------------------------
check("changing only the consultant is a save of its own",
  state({ consultant: "giorgi@enzahome.ge", currentConsultant: "nino@enzahome.ge" }), null);
check("naming a consultant on an order that has none is a save of its own",
  state({ consultant: "nino@enzahome.ge" }), null);

// ---- cancellation still needs a reason (§27) -------------------------
check("cancelling without a reason is refused",
  state({ status: "CANCELLED", consultant: "nino@enzahome.ge" }), SAVE_BLOCKED.NO_REASON);
check("cancelling with a reason goes through",
  state({ status: "CANCELLED", consultant: "nino@enzahome.ge", reason: "კლიენტმა გადაიფიქრა" }),
  null);
check("a two-character reason is not a reason",
  state({ status: "CANCELLED", consultant: "nino@enzahome.ge", reason: "ok" }),
  SAVE_BLOCKED.NO_REASON);

// the consultant is checked before the reason, so the first thing the screen
// says is the first thing missing
check("the missing consultant is reported before the missing reason",
  state({ status: "CANCELLED" }), SAVE_BLOCKED.NO_CONSULTANT);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

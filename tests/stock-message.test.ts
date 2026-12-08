import {
  DEFAULT_STOCK_MESSAGES, availabilityForQuantity, setActiveBusinessData,
  setActiveStockMessages, shortAvailability, stockMessages,
} from "@/lib/availability";
import {
  isSwitchSetting, isTextSetting, TEXT_SETTING_MAX, validateSetting,
} from "@/lib/settings-types";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

setActiveBusinessData({
  inventory: [],
  master: [{ sku: "MTS-1", productionType: "MTS", orderable: true } as never],
});

/**
 * §29: „Instead of normal price/Add to Cart, show a CONFIGURABLE message."
 * It was three string literals; 405 products show it today, and it is the
 * sentence that turns an empty shelf into a lead.
 */
check("without a setting the site says exactly what it always said",
  availabilityForQuantity("GHOST", 0).label, DEFAULT_STOCK_MESSAGES.outOfStockLabel);
check("…including the second line",
  availabilityForQuantity("GHOST", 0).note, DEFAULT_STOCK_MESSAGES.outOfStockNote);
check("…and the card's compact form",
  shortAvailability(availabilityForQuantity("GHOST", 0)),
  DEFAULT_STOCK_MESSAGES.outOfStockShort);

setActiveStockMessages({
  outOfStockLabel: "ამჟამად არ გვაქვს — შეგვიკვეთეთ",
  outOfStockNote: "დაგვიტოვეთ ნომერი და დაგიკავშირდებით",
  outOfStockShort: "შეკვეთით მოგიტანთ",
});
check("the owner's wording reaches the buy box",
  availabilityForQuantity("GHOST", 0).label, "ამჟამად არ გვაქვს — შეგვიკვეთეთ");
check("…and the note", availabilityForQuantity("GHOST", 0).note,
  "დაგვიტოვეთ ნომერი და დაგიკავშირდებით");
check("…and the card", shortAvailability(availabilityForQuantity("GHOST", 0)),
  "შეკვეთით მოგიტანთ");
// the headline is shared: a made-to-order product says the same thing
check("a made-to-order product uses the same headline",
  availabilityForQuantity("MTS-1", 0).label, "ამჟამად არ გვაქვს — შეგვიკვეთეთ");
check("…but keeps its real lead time, which is not a setting",
  availabilityForQuantity("MTS-1", 0).note, "ჩამოსვლის ვადა: 1–2 თვე");

// nothing about the wording may change what the product IS
check("the state is untouched", availabilityForQuantity("GHOST", 0).state, "out-of-stock");
check("…and so is orderability", availabilityForQuantity("GHOST", 0).canOrder, true);
check("…and knownEmpty", availabilityForQuantity("GHOST", 0).knownEmpty, true);

// a blank row must never leave 405 product pages with an empty line
setActiveStockMessages({ outOfStockLabel: "   ", outOfStockNote: "" });
check("a blank setting falls back to the default",
  availabilityForQuantity("GHOST", 0).label, DEFAULT_STOCK_MESSAGES.outOfStockLabel);
setActiveStockMessages(null);
check("…and so does no setting at all", stockMessages(), DEFAULT_STOCK_MESSAGES);

// ---- which settings may hold a sentence ------------------------------
/**
 * `delivery.fee` is read back as `numeric` inside `place_order`, so a word
 * saved into it would take the checkout down. Which keys hold text is
 * declared, never guessed from what an admin typed.
 */
check("the §29 keys are text", ["stock.out_of_stock_label", "stock.out_of_stock_note",
  "stock.out_of_stock_short"].map(isTextSetting), [true, true, true]);
check("the money keys are not",
  ["delivery.fee", "delivery.free_over"].map(isTextSetting), [false, false]);

check("a sentence is accepted for a text key",
  validateSetting("stock.out_of_stock_note", " დაგვიკავშირდით  დღესვე "),
  { ok: true, value: "დაგვიკავშირდით დღესვე" });
check("a word is refused for a money key",
  validateSetting("delivery.fee", "უფასო").ok, false);
check("…and a number is still accepted there",
  validateSetting("delivery.fee", "60"), { ok: true, value: 60 });
check("a negative fee is refused", validateSetting("delivery.fee", "-5").ok, false);
check("an empty text setting is refused rather than silently defaulted",
  validateSetting("stock.out_of_stock_note", "   ").ok, false);
check("…and one that would not fit the buy box",
  validateSetting("stock.out_of_stock_label", "ა".repeat(TEXT_SETTING_MAX + 1)).ok, false);
check("a number typed into a text setting is kept as text",
  validateSetting("stock.out_of_stock_short", "2026"), { ok: true, value: "2026" });

/**
 * 🔴 THE SWITCH THAT DECIDES WHETHER THIS SHOP TAKES CARDS is a setting like
 * any other, which means the same editor can save a word into it. A free
 * number field would also accept „2" — more likely a typo than an intention,
 * and it would read as „on".
 */
check("card payment is a switch, not a number", isSwitchSetting("payment.card_enabled"), true);
check("…and the delivery fee is not", isSwitchSetting("delivery.fee"), false);
check("off is accepted", validateSetting("payment.card_enabled", "0"), { ok: true, value: 0 });
check("on is accepted", validateSetting("payment.card_enabled", "1"), { ok: true, value: 1 });
check("anything else is refused, including a number that would read as on",
  validateSetting("payment.card_enabled", "2").ok, false);
check("…a word", validateSetting("payment.card_enabled", "true").ok, false);
check("…and nothing at all", validateSetting("payment.card_enabled", "").ok, false);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

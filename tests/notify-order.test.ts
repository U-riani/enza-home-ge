import {
  escapeHtml, orderNotificationHtml, orderNotificationSubject,
  type NotifyOrder, type NotifyOrderItem,
} from "@/lib/notify-order-body";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

const item = (over: Partial<NotifyOrderItem> = {}): NotifyOrderItem => ({
  product_name_at_purchase: "MAYFAIR დივანი",
  sku_at_purchase: "1504023",
  apex_product_code: "10000543",
  colour: "ნაცრისფერი",
  quantity: 1,
  unit_price_at_purchase: "2999.00",
  line_total: "2999.00",
  reserved: 1,
  ...over,
});

const order = (over: Partial<NotifyOrder> = {}): NotifyOrder => ({
  order_number: "ENZ-10009",
  created_at: "2026-10-16T09:30:00.000Z",
  contact_name: "ნინო ბერიძე",
  phone: "+995555123456",
  phone_verified_at: null,
  email: "nino@example.com",
  delivery_city: "თბილისი",
  delivery_address: "ჭავჭავაძის 12",
  note: null,
  payment_method: "CASH",
  subtotal: "2999.00",
  delivery_cost: "0.00",
  total: "2999.00",
  items: [item()],
  ...over,
});

// ---- the subject carries what a phone-screen notification shows ------
const subject = orderNotificationSubject(order());
check("the order number is in the subject", subject.includes("ENZ-10009"), true);
check("the customer is in the subject", subject.includes("ნინო ბერიძე"), true);
// ka-GE renders 2999.00 as "2999,00" — no thousands separator, comma decimal
check("the total is in the subject", subject.includes("2999,00"), true);

// ---- §22: the phone and whether it was ever verified -----------------
const unverified = orderNotificationHtml(order(), "https://x/admin/orders");
check("an unverified number is flagged", unverified.includes("ნომერი დაუდასტურებელია"), true);
check("…and the number is callable", unverified.includes('href="tel:+995555123456"'), true);
const verified = orderNotificationHtml(
  order({ phone_verified_at: "2026-10-16T09:00:00.000Z" }), "https://x/admin/orders");
check("a verified number says so", verified.includes("ნომერი დადასტურებულია"), true);
check("…and does not also say unverified",
  verified.includes("ნომერი დაუდასტურებელია"), false);

// ---- §23: the codes a person has to retype into the ERP --------------
check("the SKU is present", unverified.includes("SKU 1504023"), true);
check("the APEX code is present", unverified.includes("APEX 10000543"), true);
// the footer mentions APEX by design, so the assertion is about the code itself
check("a missing APEX code prints no code",
  orderNotificationHtml(order({ items: [item({ apex_product_code: null })] }), "u")
    .includes("APEX 10000543"), false);

// ---- §24: the lines with no stock hold are the whole point -----------
const noHold = orderNotificationHtml(order({ items: [item({ reserved: 0 })] }), "u");
check("a line with no reservation is called out",
  noHold.includes("ჯავშანი არ არის"), true);
check("…and the order carries a warning block",
  noHold.includes("მარაგი არ აქვს დაჯავშნილი"), true);
const partial = orderNotificationHtml(
  order({ items: [item({ quantity: 3, reserved: 1 })] }), "u");
check("a partial hold states both figures", partial.includes("დაჯავშნილია 1 / 3"), true);
check("…and still warns", partial.includes("მარაგი არ აქვს დაჯავშნილი"), true);
const fullyHeld = orderNotificationHtml(order({ items: [item({ quantity: 2, reserved: 2 })] }), "u");
check("a fully held order carries no warning",
  fullyHeld.includes("მარაგი არ აქვს დაჯავშნილი"), false);
check("…and says what is held", fullyHeld.includes("დაჯავშნილია 2"), true);
check("the warning counts the short lines, not the items",
  orderNotificationHtml(order({ items: [item(), item({ reserved: 0 }), item({ reserved: 0 })] }), "u")
    .includes("2 პოზიციას"), true);

// ---- money and totals ------------------------------------------------
check("the subtotal, delivery and total are all shown",
  ["ჯამი: 2999,00", "მიწოდება: 0,00", "სულ: 2999,00"].every((s) => unverified.includes(s)), true);
check("a delivery charge is shown as itself",
  orderNotificationHtml(order({ delivery_cost: "60.00", total: "3059.00" }), "u")
    .includes("მიწოდება: 60,00"), true);
check("the payment method is in words", unverified.includes("ნაღდი მიწოდებისას"), true);
check("an unknown payment method is passed through, not hidden",
  orderNotificationHtml(order({ payment_method: "CRYPTO" }), "u").includes("CRYPTO"), true);

// ---- the address, and its absence ------------------------------------
check("the address is shown", unverified.includes("თბილისი, ჭავჭავაძის 12"), true);
check("a missing address is said out loud",
  orderNotificationHtml(order({ delivery_city: null, delivery_address: null }), "u")
    .includes("მისამართი არ არის მითითებული"), true);
check("a note is included",
  orderNotificationHtml(order({ note: "დარეკეთ საღამოს" }), "u").includes("დარეკეთ საღამოს"), true);

// ---- escaping: a customer's own text reaches this email --------------
check("angle brackets are escaped", escapeHtml('<b>'), "&lt;b&gt;");
check("quotes are escaped", escapeHtml('"x"'), "&quot;x&quot;");
check("ampersands are escaped first", escapeHtml("&lt;"), "&amp;lt;");
const nasty = orderNotificationHtml(order({
  contact_name: '<script>alert(1)</script>',
  note: '" onmouseover="x',
  items: [item({ product_name_at_purchase: "<img src=x onerror=1>" })],
}), "u");
check("a script tag in a name cannot become markup",
  nasty.includes("<script>"), false);
check("…it is shown as text instead", nasty.includes("&lt;script&gt;"), true);
check("a quote in a note cannot break out of an attribute",
  nasty.includes('" onmouseover="x'), false);
check("an image payload in a product name is escaped",
  nasty.includes("<img src=x"), false);

// ---- the link back ---------------------------------------------------
check("the admin link is included",
  orderNotificationHtml(order(), "https://enza-home-ge.vercel.app/admin/orders")
    .includes('href="https://enza-home-ge.vercel.app/admin/orders"'), true);
check("§23 is spelled out: APEX is not written automatically",
  unverified.includes("APEX-ში შეკვეთა ავტომატურად არ იქმნება"), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

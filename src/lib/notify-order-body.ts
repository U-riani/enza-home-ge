/**
 * The email the sales team gets when an order arrives (§22, §23, §24).
 *
 * Pure and data-free so it can be tested: the composer is where the mistakes
 * live, not the HTTP call. Every value is escaped, because a customer's name
 * and note reach this email unchanged.
 *
 * What it must say, and why each part is here rather than "in the panel":
 *
 *   · the phone, and whether it was ever verified (§22 asks for exactly this —
 *     a sales call to an unverified number is the one that goes nowhere);
 *   · the lines with SKU and APEX code, because §23 has a person retyping
 *     them into the ERP by hand;
 *   · which lines have no stock hold. A line with no reservation means the
 *     website had no stock figure for it, so the order needs a manual APEX
 *     check before anyone promises a date (§24). Leaving that out would make
 *     the email read as "all good".
 */

export type NotifyOrderItem = {
  product_name_at_purchase: string;
  sku_at_purchase: string;
  apex_product_code: string | null;
  colour: string | null;
  quantity: number;
  unit_price_at_purchase: string | number;
  line_total: string | number;
  /** units held for this line; 0 means the website could not reserve any */
  reserved: number;
};

export type NotifyOrder = {
  order_number: string;
  created_at: string;
  contact_name: string;
  phone: string;
  phone_verified_at: string | null;
  email: string | null;
  delivery_city: string | null;
  delivery_address: string | null;
  note: string | null;
  payment_method: string;
  subtotal: string | number;
  delivery_cost: string | number;
  total: string | number;
  items: NotifyOrderItem[];
};

const CURRENCY = "₾";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const money = (v: string | number) =>
  `${Number(v ?? 0).toLocaleString("ka-GE", { minimumFractionDigits: 2 })} ${CURRENCY}`;

const PAYMENT: Record<string, string> = {
  CASH: "ნაღდი მიწოდებისას",
  TBC: "TBC ბარათი",
  BOG: "BOG ბარათი",
};

export function orderNotificationSubject(order: NotifyOrder): string {
  return `ახალი შეკვეთა ${order.order_number} — ${order.contact_name} · ${money(order.total)}`;
}

export function orderNotificationHtml(order: NotifyOrder, adminUrl: string): string {
  const unreserved = order.items.filter((i) => i.reserved < i.quantity);

  const lines = order.items
    .map((i) => {
      const colour = i.colour ? ` · ${escapeHtml(i.colour)}` : "";
      const codes = [
        `SKU ${escapeHtml(i.sku_at_purchase)}`,
        i.apex_product_code ? `APEX ${escapeHtml(i.apex_product_code)}` : null,
      ].filter(Boolean).join(" · ");
      const hold = i.reserved >= i.quantity
        ? `დაჯავშნილია ${i.reserved}`
        : i.reserved > 0
          ? `<strong style="color:#a3341f">დაჯავშნილია ${i.reserved} / ${i.quantity} — მარაგი შეამოწმეთ</strong>`
          : `<strong style="color:#a3341f">ჯავშანი არ არის — მარაგი APEX-ში შეამოწმეთ</strong>`;
      return `<li style="margin-bottom:8px">
        ${escapeHtml(i.product_name_at_purchase)}${colour} — ${i.quantity} ცალი ×
        ${money(i.unit_price_at_purchase)} = <strong>${money(i.line_total)}</strong><br>
        <span style="color:#666;font-size:12px">${codes} · ${hold}</span>
      </li>`;
    })
    .join("");

  const verified = order.phone_verified_at
    ? `<span style="color:#1b7a3d">ნომერი დადასტურებულია</span>`
    : `<strong style="color:#9a6b00">ნომერი დაუდასტურებელია</strong>`;

  const address = [order.delivery_city, order.delivery_address]
    .filter(Boolean)
    .map((part) => escapeHtml(String(part)))
    .join(", ");

  return `
    <div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#111">
      <p style="font-size:16px"><strong>ახალი შეკვეთა — ${escapeHtml(order.order_number)}</strong><br>
        <span style="color:#666;font-size:12px">${escapeHtml(
          new Date(order.created_at).toLocaleString("ka-GE"),
        )}</span>
      </p>

      ${unreserved.length > 0 ? `
      <p style="background:#fdf1f1;border:1px solid #e0b4b4;padding:10px">
        <strong>${unreserved.length} პოზიციას მარაგი არ აქვს დაჯავშნილი.</strong><br>
        შეკვეთის დადასტურებამდე შეამოწმეთ APEX-ში — შესაძლოა საჭირო გახდეს
        კლიენტთან დაკავშირება (§24).
      </p>` : ""}

      <p>
        <strong>${escapeHtml(order.contact_name)}</strong><br>
        <a href="tel:${escapeHtml(order.phone)}">${escapeHtml(order.phone)}</a> · ${verified}
        ${order.email ? `<br><a href="mailto:${escapeHtml(order.email)}">${escapeHtml(order.email)}</a>` : ""}
      </p>

      <ul style="padding-left:18px">${lines}</ul>

      <p>
        ჯამი: ${money(order.subtotal)}<br>
        მიწოდება: ${money(order.delivery_cost)}<br>
        <strong style="font-size:16px">სულ: ${money(order.total)}</strong><br>
        <span style="color:#666;font-size:12px">გადახდა: ${
          escapeHtml(PAYMENT[order.payment_method] ?? order.payment_method)
        }</span>
      </p>

      <p>
        <strong>მიწოდება</strong><br>
        ${address || "მისამართი არ არის მითითებული"}
        ${order.note ? `<br><span style="color:#666">${escapeHtml(order.note)}</span>` : ""}
      </p>

      <p><a href="${escapeHtml(adminUrl)}">შეკვეთის გახსნა ადმინ-პანელში</a></p>

      <p style="color:#666;font-size:12px">
        APEX-ში შეკვეთა ავტომატურად არ იქმნება — ERP-ის შეკვეთას სალესი ხელით ქმნის
        და ნომერს ადმინ-პანელში წერს (§23, §28).
      </p>
    </div>`;
}

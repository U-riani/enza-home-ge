"use client";

import { useState } from "react";
import {
  REQUEST_STATUSES, STATUS_LABEL, type RequestStatus, type SalesRequest,
} from "@/lib/request-types";
import { formatDateTime, formatPriceFlat } from "@/lib/format";
import { PRICE_UNKNOWN_LABEL } from "@/lib/pricing-types";

/**
 * One request, with the status control the sales team works through.
 *
 * The status is saved through the admin API rather than optimistically: if the
 * save fails the row says so and keeps the old value, because a request that
 * looks "contacted" but is not is worse than one that looks new.
 */
export function RequestRow({ request }: { request: SalesRequest }) {
  const [status, setStatus] = useState<RequestStatus>(request.status);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const change = async (next: RequestStatus) => {
    const previous = status;
    setSaving(true);
    setFailed(false);
    setStatus(next);
    try {
      const res = await fetch(`/api/admin/requests/${request.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setStatus(previous);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const when = formatDateTime(request.createdAt);

  return (
    <tr className={status === "NEW" ? "bg-sale/[0.04]" : undefined}>
      <td className="px-3 py-3 align-top">
        <span className="font-medium">{request.reference}</span>
        <span className="mt-1 block text-[11px] font-light text-black/55">{when}</span>
        <span className="mt-1 block text-[11px] font-light text-black/55">
          {request.kind === "CART" ? "კალათა" : "პროდუქტი"}
          {!request.priceKnown && " · ფასი დასაზუსტებელია"}
        </span>
      </td>

      <td className="px-3 py-3 align-top">
        <span className="block font-medium">{request.fullName}</span>
        <a href={`tel:${request.phone}`} className="block underline underline-offset-2">
          {request.phone}
        </a>
        {request.email && (
          <a href={`mailto:${request.email}`} className="block text-[11px] font-light text-black/55">
            {request.email}
          </a>
        )}
        {/* §5 of the specification: no OTP yet, so this is never claimed */}
        <span className="mt-1 block text-[11px] font-light text-black/55">
          {request.phoneVerifiedAt ? "ნომერი დადასტურებულია" : "ნომერი დაუდასტურებელია"}
        </span>
        {request.comment && (
          <p className="mt-2 max-w-[260px] text-[11px] font-light text-black/70">{request.comment}</p>
        )}
      </td>

      <td className="px-3 py-3 align-top">
        <ul className="space-y-1">
          {request.items.map((item, i) => (
            <li key={`${item.sku}-${i}`}>
              {item.url ? (
                <a href={item.url} className="underline underline-offset-2">
                  {item.name}
                </a>
              ) : (
                item.name
              )}
              <span className="text-black/55">
                {" "}
                × {item.quantity}
                {item.color ? ` · ${item.color}` : ""}
              </span>
              <span className="block text-[11px] font-light text-black/55">
                SKU {item.sku}
                {item.unitPrice !== null && ` · ${formatPriceFlat(item.unitPrice)}`}
              </span>
            </li>
          ))}
        </ul>
        {request.availabilityState && (
          <span className="mt-1 block text-[11px] font-light text-black/55">
            მარაგი მოთხოვნისას: {request.availabilityState}
          </span>
        )}
      </td>

      <td className="px-3 py-3 align-top whitespace-nowrap">
        {request.totalPrice === null || request.totalPrice === undefined ? (
          <span className="font-light text-black/55">{PRICE_UNKNOWN_LABEL}</span>
        ) : (
          <span className="font-medium">{formatPriceFlat(request.totalPrice)}</span>
        )}
      </td>

      <td className="px-3 py-3 align-top">
        <select
          value={status}
          disabled={saving}
          onChange={(e) => void change(e.target.value as RequestStatus)}
          aria-label={`${request.reference} — სტატუსი`}
          className="h-9 w-full min-w-[170px] border border-line-strong bg-white px-2 text-[12px] outline-none focus:border-black disabled:opacity-50"
        >
          {REQUEST_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {failed && <span className="mt-1 block text-[11px] text-sale">შენახვა ვერ მოხერხდა</span>}
      </td>
    </tr>
  );
}

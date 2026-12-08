import type { Availability } from "@/lib/availability";

const TONE: Record<Availability["state"], string> = {
  "in-stock": "text-[#1c7a4a]",
  "orderable-mts": "text-black/70",
  "orderable-mto": "text-black/70",
  "out-of-stock": "text-[#9a6b00]",
  unavailable: "text-black/55",
  unknown: "text-black/55",
};

const DOT: Record<Availability["state"], string> = {
  "in-stock": "bg-[#1c7a4a]",
  "orderable-mts": "bg-enza-blue",
  "orderable-mto": "bg-[#c98a2e]",
  "out-of-stock": "bg-[#c98a2e]",
  unavailable: "bg-black/25",
  unknown: "bg-black/20",
};

/** One-line stock state for product cards. */
export function AvailabilityBadge({ availability, text }: { availability: Availability; text: string }) {
  return (
    <p className={`flex items-center gap-[7px] text-[12px] font-light leading-4 ${TONE[availability.state]}`}>
      <span className={`h-[6px] w-[6px] shrink-0 rounded-full ${DOT[availability.state]}`} />
      {text}
    </p>
  );
}

export { TONE as availabilityTone, DOT as availabilityDot };

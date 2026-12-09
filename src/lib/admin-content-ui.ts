/** Presentation-only grouping; never changes a media slot's permanent key. */
export function groupMediaPairs<T extends { key: string }>(slots: readonly T[]): T[][] {
  const grouped = new Map<string, T[]>();
  for (const slot of slots) {
    const key = slot.key.replace(/\.(desktop|mobile)$/, "");
    const pair = grouped.get(key) ?? [];
    pair.push(slot);
    grouped.set(key, pair);
  }
  return [...grouped.values()].map(pair => [...pair].sort((a,b) =>
    Number(a.key.endsWith(".mobile")) - Number(b.key.endsWith(".mobile"))));
}

/** The enabled flag is not the same as a campaign being in its date window. */
export function campaignState(p: { is_active: boolean; starts_at: string | null; ends_at: string | null }, now: number): "disabled" | "scheduled" | "ended" | "enabled" {
  if (!p.is_active) return "disabled";
  if (p.ends_at && Date.parse(p.ends_at) < now) return "ended";
  if (p.starts_at && Date.parse(p.starts_at) > now) return "scheduled";
  return "enabled";
}

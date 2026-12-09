/** Presentation helpers for the variant workspaces; no grouping decisions are made here. */
export type VariantSearchMember = { sku: string; name: string; size: string; colour?: string | null };
export function matchesVariantSearch(key: string, members: readonly VariantSearchMember[], query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  return !needle || [key, ...members.flatMap(m => [m.sku, m.name, m.size, m.colour ?? ""])].some(v => v.toLocaleLowerCase().includes(needle));
}
export function hasVariantWarnings(group: { twins: readonly string[]; priceSpread: number }): boolean {
  return group.twins.length > 0 || group.priceSpread >= 1.25;
}
/** When a filter or refresh removes the selected entry, select the first visible entry. */
export function resolveVariantSelection<T extends { key: string }>(rows: readonly T[], selected: string | null): T | undefined {
  return rows.find(row => row.key === selected) ?? rows[0];
}

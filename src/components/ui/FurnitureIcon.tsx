/**
 * Furniture pictograms for the mega menu. The reference renders one small line
 * pictogram per menu leaf; these mirror that role with a single stroke weight.
 */

const S = {
  viewBox: "0 0 32 24",
  fill: "none" as const,
  stroke: "currentColor",
  strokeWidth: 1,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const seat = (x: number, w: number) => `M${x} 11h${w}`;

const PATHS: Record<string, React.ReactNode> = {
  armchair: (<><path d="M9 16v-6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6" /><path d="M7 16v-4a1.5 1.5 0 0 1 3 0v3M22 15v-3a1.5 1.5 0 0 1 3 0v4" /><path d="M9 16h14M8 16v3M24 16v3" /></>),
  sofa2: (<><path d="M6 16v-6a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6" /><path d="M4 16v-4a1.5 1.5 0 0 1 3 0v3M25 15v-3a1.5 1.5 0 0 1 3 0v4" /><path d="M6 16h20M16 12v4M5 16v3M27 16v3" /></>),
  sofa3: (<><path d="M4 16v-6a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v6" /><path d="M2 16v-4a1.5 1.5 0 0 1 3 0v3M27 15v-3a1.5 1.5 0 0 1 3 0v4" /><path d="M4 16h24M12 12v4M20 12v4M3 16v3M29 16v3" /></>),
  sofa4: (<><path d="M2 16v-6a2 2 0 0 1 2-2h24a2 2 0 0 1 2 2v6" /><path d="M2 16h28M9 12v4M16 12v4M23 12v4M3 16v3M29 16v3" /></>),
  corner: (<><path d="M3 6h9v6h17v5H3Z" /><path d="M12 12h17M4 17v3M28 17v3" /></>),
  sofabed: (<><path d="M4 13v-4a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v4" /><path d="M2 13h28v4H2Z" /><path d="M3 17v3M29 17v3M16 13v4" /></>),
  pouf: (<><rect x="8" y="10" width="16" height="7" rx="2" /><path d="M9 17v2M23 17v2M8 13h16" /></>),
  tvchair: (<><path d="M8 17v-7a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v3" /><path d="M21 13h6v4h-6z" /><path d="M8 17h13M9 17v3M20 17v3" /></>),
  bed: (<><path d="M3 17v-5h26v5" /><path d="M3 12V7h7v5M29 17v3M3 17v3M3 17h26" /></>),
  bedbase: (<><path d="M4 17v-4h24v4" /><path d="M4 13V6h6v7M5 17v3M27 17v3" /></>),
  base: (<><rect x="4" y="11" width="24" height="6" /><path d="M5 17v3M27 17v3" /></>),
  wardrobe2: (<><rect x="8" y="4" width="16" height="17" /><path d="M16 4v17M14 12h1M17 12h1" /></>),
  wardrobe3: (<><rect x="5" y="4" width="22" height="17" /><path d="M12.3 4v17M19.6 4v17" /></>),
  wardrobe4: (<><rect x="4" y="4" width="24" height="17" /><path d="M10 4v17M16 4v17M22 4v17" /></>),
  wardrobe5: (<><rect x="3" y="4" width="26" height="17" /><path d="M8.2 4v17M13.4 4v17M18.6 4v17M23.8 4v17" /></>),
  wardrobe6: (<><rect x="2" y="4" width="28" height="17" /><path d="M6.6 4v17M11.2 4v17M15.8 4v17M20.4 4v17M25 4v17" /></>),
  drawer: (<><rect x="6" y="7" width="20" height="11" /><path d="M6 12.5h20M14 10h4M14 15.5h4" /></>),
  dresser3: (<><rect x="7" y="4" width="18" height="17" /><path d="M7 9.7h18M7 15.3h18M14 6.8h4M14 12.4h4M14 18h4" /></>),
  dresser4: (<><rect x="7" y="3" width="18" height="18" /><path d="M7 7.5h18M7 12h18M7 16.5h18M14.5 5.2h3M14.5 9.7h3M14.5 14.2h3M14.5 18.7h3" /></>),
  dresser5: (<><rect x="7" y="2" width="18" height="20" /><path d="M7 6h18M7 10h18M7 14h18M7 18h18" /></>),
  dresser6: (<><rect x="6" y="2" width="20" height="20" /><path d="M6 5.3h20M6 8.6h20M6 11.9h20M6 15.2h20M6 18.5h20" /></>),
  nightstand1: (<><rect x="9" y="8" width="14" height="10" /><path d="M9 13h14M14 10.5h4M10 18v2M22 18v2" /></>),
  nightstand2: (<><rect x="9" y="6" width="14" height="12" /><path d="M9 12h14M14 9h4M14 15h4M10 18v2M22 18v2" /></>),
  vanity: (<><rect x="12" y="2" width="8" height="8" rx="4" /><path d="M6 14h20M7 14v6M25 14v6M12 14v-2M20 14v-2" /></>),
  bench: (<><rect x="5" y="11" width="22" height="5" rx="1.5" /><path d="M7 16v4M25 16v4" /></>),
  mirror: (<><rect x="10" y="2" width="12" height="18" rx="6" /><path d="M12 20h8" /></>),
  console: (<><path d="M4 9h24v3H4z" /><path d="M6 12v8M26 12v8M6 16h20" /></>),
  table: (<><path d="M3 10h26v2H3z" /><path d="M6 12v8M26 12v8" /></>),
  tableext: (<><path d="M5 10h22v2H5z" /><path d="M2 10h3v2H2zM27 10h3v2h-3z" /><path d="M8 12v8M24 12v8" /></>),
  chairwood: (<><path d="M11 3v10M21 3v10M11 8h10" /><path d="M9 13h14v2H9z" /><path d="M11 15v6M21 15v6" /></>),
  chairmetal: (<><path d="M11 3q0 5 0 10M21 3q0 5 0 10M11 7h10" /><path d="M9 13h14v2H9z" /><path d="M11 15l-2 6M21 15l2 6" /></>),
  officechair: (<><path d="M11 3v9h10V3" /><path d="M9 12h14v2H9zM16 14v4" /><path d="M11 21l5-3 5 3" /></>),
  desk: (<><path d="M3 9h26v2H3z" /><path d="M5 11v9M27 11v9" /><rect x="17" y="12" width="9" height="6" /><path d="M17 15h9" /></>),
  bookcase: (<><rect x="8" y="2" width="16" height="20" /><path d="M8 7h16M8 12h16M8 17h16" /></>),
  coffeetable: (<><rect x="4" y="9" width="24" height="3" /><path d="M7 12v7M25 12v7" /></>),
  sidetable: (<><rect x="10" y="8" width="12" height="3" /><path d="M12 11v9M20 11v9" /></>),
  nestedtable: (<><rect x="4" y="7" width="14" height="2.5" /><path d="M6 9.5v9M16 9.5v9" /><rect x="16" y="12" width="12" height="2.5" /><path d="M18 14.5v5M26 14.5v5" /></>),
  tvunit: (<><rect x="3" y="10" width="26" height="8" /><path d="M3 14h26M9 18v2M23 18v2" /></>),
  tvstand: (<><rect x="4" y="11" width="24" height="6" /><path d="M16 11V4M11 4h10M6 17v3M26 17v3" /></>),
  tablelamp: (<><path d="M11 4h10l3 8H8Z" /><path d="M16 12v7M11 19h10" /></>),
  chandelier: (<><path d="M16 2v5" /><path d="M8 12l8-5 8 5Z" /><path d="M10 12v3M16 12v4M22 12v3" /></>),
  floorlamp: (<><path d="M11 3h10l2 6H9Z" /><path d="M16 9v11M11 20h10" /></>),
};

export function FurnitureIcon({ name, className }: { name?: string; className?: string }) {
  const path = name ? PATHS[name] : undefined;
  if (!path) return null;
  return (
    <svg {...S} className={className} width={28} height={21} aria-hidden>
      {path}
    </svg>
  );
}

export const hasFurnitureIcon = (name?: string) => Boolean(name && PATHS[name]);

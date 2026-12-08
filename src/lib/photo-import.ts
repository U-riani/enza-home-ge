import type { Sheet } from "@/lib/import/parse";
import { isSampleIdentifier } from "@/lib/import/sample-row";

/**
 * BULK PRODUCT PHOTOS FROM A SPREADSHEET (owner's request, 2026-11-14).
 *
 * A file with a product — by SKU or by name — and the address of its
 * photograph, applied to the catalogue in one pass.
 *
 * Pure and client-safe: the browser parses the workbook and shows the preview,
 * the server matches and writes, and both have to agree about what a row means
 * or the preview would promise something else than the apply does.
 *
 * 🔴 THREE RULES, AND EACH ONE EXISTS BECAUSE OF SOMETHING IN THIS CATALOGUE.
 *
 * 1. A NAME MUST MATCH EXACTLY ONE PRODUCT. Names here are not unique —
 *    measured 2026-11-14: 49 products are called „საშინაო ტექსტილი", „NOAH
 *    ზეწარი 100x200" exists five times, and dozens are called just „LEGATO".
 *    A name that matches two products is REFUSED, not applied to both: the
 *    owner would be replacing photographs on products they never looked at.
 *    A SKU is exact and is always preferred when the row carries one.
 *
 * 2. THE ADDRESS MUST BE A PHOTOGRAPH, not a page that shows one. A Google
 *    Drive or Dropbox share link returns an HTML page, so pasting one into
 *    this column gives every product a broken image and nothing says so until
 *    a customer sees it. The shape is checked here and the server then fetches
 *    each address and checks what actually comes back.
 *
 * 3. HTTPS ONLY. The database refuses anything else
 *    (`products_admin_image_is_https`), so catching it here turns a failed
 *    write into a line in the preview.
 */

export type PhotoRow = {
  /** 1-based row in the sheet, so a problem can be pointed at */
  row: number;
  sku: string;
  name: string;
  url: string;
};

export const PHOTO_COLUMNS = {
  sku: ["sku", "კოდი", "არტიკული", "პროდუქტის კოდი", "code", "item id"],
  name: ["name", "დასახელება", "სახელი", "პროდუქტი", "product", "name_ka"],
  url: ["url", "ფოტო", "photo", "image", "სურათი", "ბმული", "link", "photo url"],
} as const;

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** The spelling two names are compared in: trimmed, collapsed, case-folded. */
export function normaliseName(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().toLocaleLowerCase("ka-GE");
}

/** Zero-padded identifiers appear in the owner's exports; the catalogue has none. */
export function normaliseSku(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

function findColumn(header: Sheet[number], aliases: readonly string[]): number {
  const cells = (header ?? []).map(norm);
  for (const alias of aliases) {
    const i = cells.indexOf(alias);
    if (i !== -1) return i;
  }
  for (const alias of aliases) {
    const i = cells.findIndex((c) => c.includes(alias));
    if (i !== -1) return i;
  }
  return -1;
}

/**
 * Hosts that serve a PAGE at a share link rather than the file.
 *
 * Named rather than guessed at, and the message says what to do instead,
 * because „this link does not work" is not actionable when the link opens
 * perfectly well in the owner's own browser.
 */
export const SHARE_LINK_HINTS: { test: RegExp; hint: string }[] = [
  {
    test: /drive\.google\.com|docs\.google\.com/,
    hint: "Google Drive-ის ბმული ფოტოს ნაცვლად გვერდს აბრუნებს — საჭიროა პირდაპირი ფაილის მისამართი.",
  },
  {
    test: /dropbox\.com/,
    hint: 'Dropbox-ის ბმული გვერდს აბრუნებს — ბოლოს ?raw=1 სჭირდება ან პირდაპირი მისამართი.',
  },
  {
    test: /onedrive\.live\.com|1drv\.ms/,
    hint: "OneDrive-ის ბმული გვერდს აბრუნებს — საჭიროა პირდაპირი ფაილის მისამართი.",
  },
];

export type UrlProblem = string | null;

/** What is wrong with this address, before anything is fetched. */
export function urlProblem(url: string): UrlProblem {
  const v = url.trim();
  if (!v) return "ფოტოს მისამართი ცარიელია.";
  if (/\s/.test(v)) return "მისამართში ჰარე არის.";
  if (v.startsWith("http://")) return "მისამართი https-ით უნდა იწყებოდეს.";
  if (!v.startsWith("https://")) return "მისამართი https-ით უნდა იწყებოდეს.";
  if (v.length > 600) return "მისამართი ძალიან გრძელია.";
  for (const { test, hint } of SHARE_LINK_HINTS) if (test.test(v)) return hint;
  return null;
}

export type SheetProblem = { row: number; message: string };

export type ParsedPhotoSheet = {
  rows: PhotoRow[];
  problems: SheetProblem[];
  /** which columns were found, so the screen can say what it read */
  columns: { sku: boolean; name: boolean; url: boolean };
};

export const PHOTO_ROW_LIMIT = 5000;

/**
 * Reads the sheet into rows, keeping every refusal with its row number.
 *
 * A row with neither a SKU nor a name, or with no address, is a problem and
 * not a silent skip: a file that imports 300 of its 400 lines without saying
 * which 100 were dropped is how a catalogue ends up half-updated.
 */
export function parsePhotoSheet(sheet: Sheet): ParsedPhotoSheet {
  const problems: SheetProblem[] = [];
  const rows: PhotoRow[] = [];

  let headerAt = -1;
  let cols = { sku: -1, name: -1, url: -1 };
  for (let i = 0; i < Math.min(sheet.length, 8); i++) {
    const c = {
      sku: findColumn(sheet[i], PHOTO_COLUMNS.sku),
      name: findColumn(sheet[i], PHOTO_COLUMNS.name),
      url: findColumn(sheet[i], PHOTO_COLUMNS.url),
    };
    if (c.url !== -1 && (c.sku !== -1 || c.name !== -1)) { headerAt = i; cols = c; break; }
  }
  if (headerAt === -1) {
    return {
      rows: [],
      problems: [{
        row: 1,
        message: "სათაურების სტრიქონი ვერ მოიძებნა — საჭიროა სვეტი ფოტო/URL "
          + "და SKU ან დასახელება.",
      }],
      columns: { sku: false, name: false, url: false },
    };
  }

  const seen = new Set<string>();
  for (let i = headerAt + 1; i < sheet.length; i++) {
    const line = sheet[i] ?? [];
    const sku = cols.sku === -1 ? "" : normaliseSku(line[cols.sku]);
    const name = cols.name === -1 ? "" : String(line[cols.name] ?? "").trim();
    const url = String(line[cols.url] ?? "").trim();
    if (!sku && !name && !url) continue; // a blank line is not a problem
    // the downloadable sample's own row — see `import/sample-row.ts`
    if (isSampleIdentifier(sku) || isSampleIdentifier(name)) continue;
    const at = i + 1;

    if (!sku && !name) { problems.push({ row: at, message: "არც SKU, არც დასახელება." }); continue; }
    const bad = urlProblem(url);
    if (bad) { problems.push({ row: at, message: bad }); continue; }

    // the same product twice in one file: the last line would silently win
    const key = sku ? `sku:${sku}` : `name:${normaliseName(name)}`;
    if (seen.has(key)) {
      problems.push({ row: at, message: "ეს პროდუქტი ფაილში უკვე იყო." });
      continue;
    }
    seen.add(key);

    rows.push({ row: at, sku, name, url });
    if (rows.length >= PHOTO_ROW_LIMIT) {
      problems.push({ row: at, message: `ფაილში ${PHOTO_ROW_LIMIT}-ზე მეტი სტრიქონია — დანარჩენი არ წაკითხულა.` });
      break;
    }
  }

  return { rows, problems, columns: { sku: cols.sku !== -1, name: cols.name !== -1, url: cols.url !== -1 } };
}

// ---------------------------------------------------------------------
// matching a row to a product
// ---------------------------------------------------------------------

export type Candidate = { sku: string; name: string; current: string | null };

export type Resolution =
  | { state: "ready"; row: PhotoRow; sku: string; name: string; current: string | null }
  | { state: "unchanged"; row: PhotoRow; sku: string; name: string }
  | { state: "missing"; row: PhotoRow; message: string }
  | { state: "ambiguous"; row: PhotoRow; message: string; skus: string[] };

/**
 * Which product a row means.
 *
 * A SKU wins outright. A name must land on exactly one product, and the
 * refusal lists the SKUs it hit so the owner can put one of them in the file
 * instead of guessing why the line did nothing.
 */
export function resolveRow(
  row: PhotoRow,
  bySku: Map<string, Candidate>,
  byName: Map<string, Candidate[]>,
): Resolution {
  let hit: Candidate | undefined;

  if (row.sku) {
    hit = bySku.get(row.sku);
    if (!hit) {
      // Neither this import nor the unified one CREATES a product — they only
      // change products that already exist. Saying where a new SKU does get
      // created turns a dead end into the next step (owner asked, 2026-11-19).
      return {
        state: "missing",
        row,
        message: `SKU ${row.sku} კატალოგში ვერ მოიძებნა — ახალი პროდუქტი `
          + "იქმნება „პროდუქტების ბაზის\" იმპორტით.",
      };
    }
  } else {
    const all = byName.get(normaliseName(row.name)) ?? [];
    if (all.length === 0) {
      return { state: "missing", row, message: "ამ დასახელებით პროდუქტი ვერ მოიძებნა." };
    }
    if (all.length > 1) {
      return {
        state: "ambiguous",
        row,
        skus: all.map((c) => c.sku),
        message: `ამ დასახელებით ${all.length} პროდუქტია — მიუთითეთ SKU.`,
      };
    }
    hit = all[0];
  }

  if ((hit.current ?? "") === row.url) {
    return { state: "unchanged", row, sku: hit.sku, name: hit.name };
  }
  return { state: "ready", row, sku: hit.sku, name: hit.name, current: hit.current };
}

export type PhotoSummary = {
  ready: number;
  unchanged: number;
  missing: number;
  ambiguous: number;
  unreachable: number;
};

export function summarise(
  resolutions: Resolution[], unreachable: number = 0,
): PhotoSummary {
  const n = (state: Resolution["state"]) => resolutions.filter((r) => r.state === state).length;
  return {
    ready: n("ready"),
    unchanged: n("unchanged"),
    missing: n("missing"),
    ambiguous: n("ambiguous"),
    unreachable,
  };
}

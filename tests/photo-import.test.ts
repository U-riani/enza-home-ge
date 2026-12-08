import {
  PHOTO_ROW_LIMIT, normaliseName, normaliseSku, parsePhotoSheet, resolveRow,
  summarise, urlProblem, type Candidate, type PhotoRow,
} from "@/lib/photo-import";

/**
 * Bulk product photographs from a spreadsheet (owner's request, 2026-11-14).
 *
 * The two rules that protect the catalogue, and why each is here:
 *
 *   · A NAME THAT MATCHES TWO PRODUCTS IS REFUSED. Measured on this catalogue:
 *     49 products are called „საშინაო ტექსტილი", „NOAH ზეწარი 100x200" exists
 *     five times and dozens are called just „LEGATO". Applying one photograph
 *     to all of them would replace pictures on products the owner never looked
 *     at, and nothing on any screen would say so;
 *   · A SHARE LINK IS NOT A PHOTOGRAPH. A Google Drive URL is well-formed
 *     https and returns an HTML page. Written into the catalogue it is a
 *     broken image on a product page, discovered by a customer.
 */

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// ---- reading the sheet ------------------------------------------------
const header = ["SKU", "დასახელება", "ფოტო"];
const sheet = (...rows: unknown[][]) => [header, ...rows] as (string | number)[][];

check("a clean file reads every row",
  parsePhotoSheet(sheet(
    ["1361960", "ENRIC", "https://cdn.example.com/a.jpg"],
    ["1361962", "ENRIC", "https://cdn.example.com/b.jpg"],
  )).rows.map((r) => [r.row, r.sku, r.url]),
  [[2, "1361960", "https://cdn.example.com/a.jpg"],
   [3, "1361962", "https://cdn.example.com/b.jpg"]]);

check("the header is found below a title row",
  parsePhotoSheet([
    ["ფოტოების ფაილი", "", ""],
    header,
    ["1", "A", "https://x.ge/a.jpg"],
  ]).rows.length, 1);

check("a file with no usable header says so",
  parsePhotoSheet([["a", "b"], ["1", "2"]]).problems[0].message.includes("სათაურების"), true);

check("blank lines are skipped without complaint",
  parsePhotoSheet(sheet(
    ["", "", ""],
    ["1", "A", "https://x.ge/a.jpg"],
    ["", "", ""],
  )), {
    rows: [{ row: 3, sku: "1", name: "A", url: "https://x.ge/a.jpg" }],
    problems: [],
    columns: { sku: true, name: true, url: true },
  });

check("a row with no product is a reported problem, not a silent skip",
  parsePhotoSheet(sheet(["", "", "https://x.ge/a.jpg"])).problems,
  [{ row: 2, message: "არც SKU, არც დასახელება." }]);

check("the same product twice in one file is refused",
  parsePhotoSheet(sheet(
    ["1", "A", "https://x.ge/a.jpg"],
    ["1", "A", "https://x.ge/b.jpg"],
  )).problems,
  [{ row: 3, message: "ეს პროდუქტი ფაილში უკვე იყო." }]);

check("a file with only names still reads",
  parsePhotoSheet([["დასახელება", "ფოტო"], ["ENRIC", "https://x.ge/a.jpg"]]).rows.length, 1);

check("a zero-padded identifier matches the catalogue's own spelling",
  normaliseSku("01249754"), "1249754");
check("a non-numeric code is left alone", normaliseSku(" AB-12 "), "AB-12");
check("names are compared folded", normaliseName("  ENRIC   სავარძელი "), "enric სავარძელი");

// ---- 🔴 the address ---------------------------------------------------
check("a plain https photo is accepted", urlProblem("https://cdn.example.com/a.jpg"), null);
check("http is refused before the database refuses it",
  urlProblem("http://cdn.example.com/a.jpg")?.includes("https"), true);
check("an empty address is refused", urlProblem("")?.includes("ცარიელია"), true);
check("an address with a space is refused", urlProblem("https://x.ge/a b.jpg")?.includes("ჰარე"), true);
check("🔴 a Google Drive share link is refused with the reason",
  urlProblem("https://drive.google.com/file/d/abc/view")?.includes("Drive"), true);
check("🔴 a Dropbox share link too",
  urlProblem("https://www.dropbox.com/s/abc/a.jpg?dl=0")?.includes("Dropbox"), true);
check("a OneDrive share link too",
  urlProblem("https://1drv.ms/u/s!abc")?.includes("OneDrive"), true);
check("a long address is refused", urlProblem(`https://x.ge/${"a".repeat(700)}.jpg`)?.includes("გრძელია"), true);

// ---- matching to a product -------------------------------------------
const c = (sku: string, name: string, current: string | null = null): Candidate =>
  ({ sku, name, current });
const bySku = new Map([["1", c("1", "ENRIC")], ["2", c("2", "NOAH", "https://x.ge/old.jpg")]]);
const byName = new Map([
  ["enric", [c("1", "ENRIC")]],
  ["საშინაო ტექსტილი", [c("9", "საშინაო ტექსტილი"), c("10", "საშინაო ტექსტილი")]],
]);
const row = (over: Partial<PhotoRow>): PhotoRow =>
  ({ row: 2, sku: "", name: "", url: "https://x.ge/new.jpg", ...over });

check("a SKU resolves exactly",
  resolveRow(row({ sku: "1" }), bySku, byName).state, "ready");
check("an unknown SKU is reported with its number",
  (resolveRow(row({ sku: "77" }), bySku, byName) as { message: string }).message
    .includes("SKU 77"), true);
// neither importer creates a product, so the message has to say where one is
// created — otherwise an unknown SKU is a dead end with no next step
check("an unknown SKU is told where a new product IS created",
  (resolveRow(row({ sku: "77" }), bySku, byName) as { message: string }).message
    .includes("პროდუქტების ბაზის"), true);
check("a unique name resolves",
  (resolveRow(row({ name: "ENRIC" }), bySku, byName) as { sku: string }).sku, "1");
check("the name is matched case-insensitively",
  (resolveRow(row({ name: "  enric " }), bySku, byName) as { sku: string }).sku, "1");
check("🔴 a name matching two products is refused, not applied to both",
  resolveRow(row({ name: "საშინაო ტექსტილი" }), bySku, byName),
  {
    state: "ambiguous",
    row: row({ name: "საშინაო ტექსტილი" }),
    skus: ["9", "10"],
    message: "ამ დასახელებით 2 პროდუქტია — მიუთითეთ SKU.",
  });
check("an unknown name is reported",
  resolveRow(row({ name: "ვერაფერი" }), bySku, byName).state, "missing");
check("the SKU wins when a row has both",
  (resolveRow(row({ sku: "1", name: "საშინაო ტექსტილი" }), bySku, byName) as { sku: string }).sku,
  "1");
check("re-importing the same address changes nothing",
  resolveRow(row({ sku: "2", url: "https://x.ge/old.jpg" }), bySku, byName).state, "unchanged");
check("a different address on the same product is a change",
  resolveRow(row({ sku: "2", url: "https://x.ge/new.jpg" }), bySku, byName).state, "ready");

// ---- the summary the screen prints ------------------------------------
check("the summary counts each outcome",
  summarise([
    resolveRow(row({ sku: "1" }), bySku, byName),
    resolveRow(row({ sku: "2", url: "https://x.ge/old.jpg" }), bySku, byName),
    resolveRow(row({ sku: "77" }), bySku, byName),
    resolveRow(row({ name: "საშინაო ტექსტილი" }), bySku, byName),
  ], 3),
  { ready: 1, unchanged: 1, missing: 1, ambiguous: 1, unreachable: 3 });

// ---- the ceiling ------------------------------------------------------
const huge = parsePhotoSheet(sheet(
  ...Array.from({ length: PHOTO_ROW_LIMIT + 20 }, (_, i) => [String(i + 1), "A", "https://x.ge/a.jpg"]),
));
check("a file past the ceiling stops and says so", huge.rows.length, PHOTO_ROW_LIMIT);
check("…rather than truncating in silence",
  huge.problems.at(-1)?.message.includes(String(PHOTO_ROW_LIMIT)), true);

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

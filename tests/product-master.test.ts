import { parseProductMasterSheet } from "@/lib/import/productMaster";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}

// a file the way owners actually send them: a title row, then the header
const sheet = [
  ["ენზა ჰოუმი — პროდუქტების ბაზა", "", "", "", ""],
  ["", "", "", "", ""],
  ["შტრიხკოდი", "არტიკული", "დასახელება", "კატეგორია", "ქვეკატეგორია", "ხილული"],
  ["1003700", "10000543", "CORAL ნაკრები", "Textile", "bedding; covers", "დიახ"],
  ["  1014096  ", "", "", "soft", "", "არა"],
  ["", "", "", "", "", ""],
  ["1019352", "10000544", "MAYFAIR", "soft", "sofa-sets", ""],
];

const parsed = parseProductMasterSheet(sheet);

check("header found on the third row", parsed.headerRow, 3);
check("every column mapped", Object.keys(parsed.mapping).sort(),
  ["artic", "category", "isVisible", "name", "barcode", "subcategories"].sort());
check("blank lines are skipped, not rejected", parsed.rows.length, 3);
check("barcode whitespace is retained for rejection", parsed.rows[1].barcode, "  1014096  ");
check("apex code read", parsed.rows[0].artic, "10000543");
check("empty cell becomes null, not an empty string", parsed.rows[1].artic, null);
check("category lowercased", parsed.rows[0].category, "textile");
check("subcategories split and trimmed", parsed.rows[0].subcategories, ["bedding", "covers"]);
check("no subcategory column value → null", parsed.rows[1].subcategories, null);
check("Georgian yes → true", parsed.rows[0].isVisible, true);
check("Georgian no → false", parsed.rows[1].isVisible, false);
check("blank visibility → null (leave as is)", parsed.rows[2].isVisible, null);
check("row numbers point at the spreadsheet line", parsed.rows.map((r) => r.rowNumber), [4, 5, 7]);
check("a field with no column at all stays undefined-free", parsed.rows[0].brand, null);

// a file with no SKU column cannot be matched to anything
const noSku = parseProductMasterSheet([["დასახელება", "ფასი"], ["სკამი", "100"]]);
check("missing SKU column is reported", noSku.missingRequired, true);
check("…and yields no rows", noSku.rows.length, 0);

// the English template must work as well as the Georgian one
const english = parseProductMasterSheet([
  ["Barcode", "Artic", "Name", "Brand", "Material", "Active"],
  ["X-1", "A-1", "Chair", "Enza", "Oak", "yes"],
]);
check("english headers map", english.rows[0].brand, "Enza");
check("english material maps", english.rows[0].material, "Oak");
check("english boolean maps", english.rows[0].isActive, true);

check("website SKU preserves leading zeroes", parseProductMasterSheet([["Barcode","Name"],["00123","Chair"]]).rows[0].barcode, "00123");
const extended = parseProductMasterSheet([
  ["Barcode","Name KA","Name EN","Subtitle EN","Description EN","Colour EN","Collection","Size","Variant Group","Badge","Badge EN"],
  ["000321","სკამი","Chair","Oak frame","English description","Brown","CORDELL","80x90","cordell-chairs","ახალი","New"],
  ["000322","მაგიდა","","","","","","","","",""],
]);
check("extended fields map to exact values", [extended.rows[0].barcode,extended.rows[0].name,extended.rows[0].nameEn,extended.rows[0].subtitleEn,extended.rows[0].descriptionEn,extended.rows[0].colourEn,extended.rows[0].collection,extended.rows[0].size,extended.rows[0].variantGroup,extended.rows[0].badge,extended.rows[0].badgeEn], ["000321","სკამი","Chair","Oak frame","English description","Brown","CORDELL","80x90","cordell-chairs","ახალი","New"]);
check("blank extended fields remain null", [extended.rows[1].nameEn,extended.rows[1].collection,extended.rows[1].variantGroup,extended.rows[1].badgeEn],[null,null,null,null]);
check("oversized group stays intact for database validation",parseProductMasterSheet([["Barcode","Variant Group"],["x","a".repeat(81)]]).rows[0].variantGroup?.length,81);
console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

check("legacy SKU header is refused",parseProductMasterSheet([["SKU","Artic"],["01","A"]]).missingRequired,true);
check("Artic alone is refused",parseProductMasterSheet([["Artic","Name"],["A","Chair"]]).missingRequired,true);
check("duplicate barcode headers are refused",parseProductMasterSheet([["Barcode","შტრიხკოდი"],["01","02"]]).missingRequired,true);
check("three distinct codes preserve zeros",parseProductMasterSheet([["Barcode","Artic","Grouping Code"],["001","002","003"]]).rows.map(r=>[r.barcode,r.artic,r.groupingCode]),[["001","002","003"]]);
if(fail)process.exit(1);

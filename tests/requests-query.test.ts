import {
  EMPTY_REQUEST_FILTER, OPEN_STATUSES, REQUESTS_PER_PAGE, requestFilterFromParams,
  requestFilterToParams, requestsCountQuery, requestsQuery,
} from "@/lib/requests-query";

let pass = 0, fail = 0;
function check(label: string, got: unknown, want: unknown) {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  FAIL ${label}\n       got  ${a}\n       want ${b}`); }
}
const params = (s: string) => new URLSearchParams(s);

/**
 * These are the leads — somebody who asked to be called back about a sofa.
 * The screen read the newest 200 with no search and no second page, so a
 * request older than that could not be found at all.
 */
check("the first page asks for one page, newest first",
  requestsQuery(EMPTY_REQUEST_FILTER),
  `special_order_requests?select=*&order=created_at.desc&limit=${REQUESTS_PER_PAGE}&offset=0`);
check("…and the second skips one",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, page: 2 }).endsWith(`&offset=${REQUESTS_PER_PAGE}`), true);

check("a search looks where a lead is known by",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, q: "EH-4K5" }).includes(
    "or=(reference.ilike.*EH-4K5*,full_name.ilike.*EH-4K5*," +
    "phone.ilike.*EH-4K5*,email.ilike.*EH-4K5*)"), true);
check("a status narrows it",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, status: "CONTACTED" }).includes("&status=eq.CONTACTED"), true);

/** „What still needs answering" is the question this screen is opened with. */
check("the open filter asks for every status that still needs somebody",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, openOnly: true })
    .includes(`&status=in.(${OPEN_STATUSES.join(",")})`), true);
check("…and a finished one is not among them",
  OPEN_STATUSES.includes("COMPLETED" as never), false);
check("a chosen status wins over the open filter, rather than fighting it",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, status: "CANCELLED", openOnly: true })
    .includes("status=in."), false);

check("punctuation that would change the query's meaning is removed",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, q: "(555),*" }).includes("reference.ilike.*555*"), true);
check("one character is not a search",
  requestsQuery({ ...EMPTY_REQUEST_FILTER, q: "5" }).includes("or=("), false);
check("the count asks the same question without the rows",
  requestsCountQuery({ ...EMPTY_REQUEST_FILTER, status: "NEW" }),
  "special_order_requests?select=id&status=eq.NEW");

check("an unknown status never reaches the database",
  requestFilterFromParams(params("status=DROP")).status, "ALL");
check("the page number is clamped", requestFilterFromParams(params("page=9999")).page, 400);
check("the toolbar writes only what is set",
  requestFilterToParams({ q: "ეკა", status: "ALL", openOnly: true, page: 3 }),
  "?q=%E1%83%94%E1%83%99%E1%83%90&open=1&page=3");
check("…and nothing when nothing is", requestFilterToParams(EMPTY_REQUEST_FILTER), "");

console.log(`requests-query: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

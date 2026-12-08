import { NextResponse } from "next/server";
import { listingQueryFromParams, listingSourceFromParams, queryListing } from "@/lib/listing";

export const runtime = "nodejs";

/**
 * A page of a listing: the filter, sort and "show more" actions call this.
 *
 * The server renders the first page into the HTML; everything after it comes
 * through here, eighteen cards at a time, instead of the browser holding the
 * whole category in memory.
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const page = await queryListing(
    listingSourceFromParams(params),
    listingQueryFromParams(params),
  );

  return NextResponse.json(page, {
    // the catalogue is cached for an hour upstream; a minute at the edge keeps
    // a burst of filter clicks off the database without making a published
    // price wait
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
  });
}

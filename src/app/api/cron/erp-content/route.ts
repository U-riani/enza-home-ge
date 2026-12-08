import { NextResponse } from "next/server";
import { ADMIN_DB_READY, rpcAdmin, selectAllAdmin } from "@/lib/admin-db";
import { ERP_READY, readErpSizes } from "@/lib/erp/read";
import { planRows, planSizes, type OurProduct } from "@/lib/erp/content-plan";
import { profileVariants } from "@/lib/erp/variant-plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Brings the one content field the ERP can supply into the catalogue
 * (owner's item 2, step 3).
 *
 * DRY BY DEFAULT. `?apply=1` is the only thing that writes, because the
 * counts an admin approves have to be the counts that land — the stock sync
 * earned that rule and this follows it. A dry run also journals nothing.
 *
 * Not on a schedule yet, and deliberately not folded into the nightly stock
 * sync: quantities run to a deadline every night and content does not need
 * to share that critical path. Give it a cron entry once a few runs have
 * been watched.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET არ არის კონფიგურირებული." }, { status: 503 });
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "არ არის ავტორიზებული." }, { status: 401 });
  }
  if (!ERP_READY || !ADMIN_DB_READY) {
    return NextResponse.json(
      { skipped: !ERP_READY ? "ERP_DB_*" : "SUPABASE_SERVICE_ROLE_KEY" },
      { status: 503 },
    );
  }

  const apply = new URL(req.url).searchParams.get("apply") === "1";
  const started = Date.now();

  try {
    const [erp, ours] = await Promise.all([
      readErpSizes(),
      // paged: PostgREST caps a single read at 1,000 rows and still answers 200
      selectAllAdmin<OurProduct>("products?select=sku,apex_product_code,size", "sku"),
    ]);

    const plan = planSizes(erp, ours);
    const rows = planRows(plan);

    // The plan above is computed here and is the decision an admin approves.
    // The database's own count is a CROSS-CHECK, not the source of it — so a
    // dry run still reports the plan when the writer is not installed yet,
    // instead of failing and telling nobody anything.
    let result: unknown = { received: 0, note: "nothing to write" };
    if (rows.length > 0) {
      try {
        result = await rpcAdmin<Record<string, unknown>>("apply_erp_sizes", {
          p_rows: rows, p_by: "erp-content", p_dry_run: !apply,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (apply) throw err;
        result = { unavailable: message.slice(0, 160) };
      }
    }

    return NextResponse.json({
      ok: true,
      applied: apply,
      tookMs: Date.now() - started,
      erp: { rowsWithSize: erp.length },
      catalogue: {
        // expected to equal the catalogue; 1,000 means the paging broke again
        read: ours.length,
        linked: ours.filter((p) => p.apex_product_code).length,
      },
      plan: {
        considered: plan.considered,
        wouldFill: plan.fills.length,
        wouldChange: plan.changes.length,
        unchanged: plan.unchanged,
        erpEmpty: plan.empty,
        unlinkedErpRows: plan.unlinked,
        // the decision this does NOT take: `240X220` and `240x220` are one
        // shelf to a person and two strings to a database
        distinctSizes: plan.distinct,
        sampleFills: plan.fills.slice(0, 8),
        sampleChanges: plan.changes.slice(0, 8),
      },
      write: result,
      // item 5: does the ERP already know which products are the same thing
      // in another size? Reported alongside the size plan because it is read
      // from the same rows — and measured before a grouping key is invented.
      variants: profileVariants(erp, ours),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/erp-content] failed:", message);
    return NextResponse.json({ error: message.slice(0, 200) }, { status: 500 });
  }
}

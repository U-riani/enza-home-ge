import { NextResponse } from "next/server";
import {
  ADMIN_DB_READY, insertAdmin, rpcAdmin, selectAdmin, selectAllAdmin,
} from "@/lib/admin-db";
import { notifySyncFailure } from "@/lib/notify";
import { ERP_READY, readErp } from "@/lib/erp/read";
import {
  planFeed, planLinks, planWarehouses,
  type OurProduct, type WarehousePlan,
} from "@/lib/erp/plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** The whole job measured ~4s on the live data; this leaves room for a bad day. */
export const maxDuration = 60;

/**
 * The daily stock synchronisation §17 asks for, at 05:00 Tbilisi.
 *
 * Three steps, in this order, because each needs the one before it:
 *
 *   1. warehouses (§11) — a quantity cannot be stored for a warehouse the
 *      website has never heard of;
 *   2. the product link (§10) — `apply_stock_sync` matches a feed row by
 *      `apex_product_code`, so a new ERP product is invisible until its id is
 *      on our product;
 *   3. the feed itself, through `apply_stock_sync` — the same function the
 *      admin screen calls. Writing the quantities here instead would be a
 *      second implementation of §18/§19, and the §45 journal entry would stop
 *      being the one record of what happened.
 *
 * WHAT IT WILL NOT DO. It never writes to the ERP. It does not touch prices —
 * the ERP has 3,685 of them and the website shows only the owner's published
 * Georgian list. It does not release reservations: §16 forbids a sync from
 * touching them at all, which is why §15.3's release is a separate screen.
 *
 * Authorisation: Vercel sends `Authorization: Bearer $CRON_SECRET` with a cron
 * invocation when that variable is set. Without the variable this endpoint
 * refuses everything rather than running for whoever finds the URL.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET არ არის კონფიგურირებული — ენდპოინტი დახურულია." },
      { status: 503 },
    );
  }
  if (req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "არ არის ავტორიზებული." }, { status: 401 });
  }

  if (!ERP_READY || !ADMIN_DB_READY) {
    // not a failure: nothing has been configured yet, and a journal full of
    // failed runs would bury the real ones
    return NextResponse.json(
      {
        skipped: true,
        reason: !ERP_READY
          ? "ERP_DB_* არ არის კონფიგურირებული"
          : "SUPABASE_SERVICE_ROLE_KEY არ არის კონფიგურირებული",
      },
      { status: 503 },
    );
  }

  const started = Date.now();
  try {
    const erp = await readErp();

    // ---- 1. warehouses (§11) ----------------------------------------
    const warehouses = planWarehouses(erp.warehouses);
    if (warehouses.length > 0) await upsertWarehouses(warehouses);

    // ---- 2. the product link (§10) ----------------------------------
    // paged: PostgREST caps a single read at 1,000 rows without saying so, and
    // a short catalogue read means a short feed and a sync that reports
    // SUCCESS over a fraction of the stock. `sku` is unique, so the paging is
    // stable.
    const ours = await selectAllAdmin<OurProduct>(
      "products?select=sku,apex_product_code", "sku",
    );
    const plan = planLinks(ours, erp.products);
    let linkError: string | null = null;
    if (plan.links.length > 0) {
      try {
        await rpcAdmin("link_products_to_apex", { p_links: plan.links });
      } catch (err) {
        // the stock step only needs the products already linked, and refreshing
        // 2,372 quantities is worth more than failing the night over products
        // that were not linked yet. The response says so rather than hiding it.
        linkError = err instanceof Error ? err.message.slice(0, 200) : String(err);
        console.error("[cron/stock-sync] linking failed, continuing:", linkError);
      }
    }

    // ---- 3. the feed (§17, §18, §19, §45) ---------------------------
    const linkedIds = new Set<string>([
      ...(linkError ? [] : plan.links.map((l) => l.apex_product_code)),
      ...ours.map((p) => p.apex_product_code).filter((v): v is string => Boolean(v)),
    ]);
    const feed = planFeed(erp.quantities, linkedIds);

    const result = feed.length > 0
      ? await rpcAdmin<Record<string, unknown>>("apply_stock_sync", {
          p_rows: feed, p_by: "cron", p_dry_run: false,
          // only this caller may claim the whole picture: it reads the entire
          // ERP every night, so a (product, warehouse) row missing from the
          // feed means the shelf is empty rather than unreported. Rows the
          // feed does not mention are zeroed, scoped to the warehouses it
          // covered (§18) — without this they kept their last quantity for
          // ever and the storefront kept selling from them.
          p_full_feed: true,
        })
      : null;

    const stock = result as { status?: string; failed?: number; received?: number } | null;
    if (stock && (stock.status === "FAILED" || (stock.failed ?? 0) > 0)) {
      await notifySyncFailure(
        `სინქრონიზაცია დასრულდა სტატუსით ${stock.status} — ${stock.failed} ხაზი ვერ ჩაიწერა.`,
        { received: stock.received, failed: stock.failed, log: stock_log(result) },
      );
    }

    return NextResponse.json({
      ok: true,
      tookMs: Date.now() - started,
      erp: {
        readMs: erp.readMs,
        warehouses: erp.warehouses.length,
        products: erp.products.length,
        quantities: erp.quantities.length,
      },
      // kept, not debug scaffolding: this pair is what caught a truncated read.
      // PostgREST caps a single select at 1,000 rows and still answers 200, so
      // the sync once refreshed 482 of 10,479 stock rows and reported SUCCESS.
      // `read` is expected to equal the catalogue size; if it is 1,000, the
      // paging has broken again.
      catalogue: {
        read: ours.length,
        alreadyLinked: ours.filter((p) => p.apex_product_code).length,
      },
      links: {
        error: linkError,
        written: linkError ? 0 : plan.links.length,
        wouldWrite: plan.links.length,
        unchanged: plan.unchanged,
        // a product already pointing at a different ERP id is left alone and
        // reported: re-pointing it would silently move its stock
        conflicts: plan.conflicts.slice(0, 20),
        conflictCount: plan.conflicts.length,
        duplicateBarcodes: plan.duplicateBarcodes.slice(0, 20),
      },
      stock: result ?? { skipped: "no feed rows for linked products" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // the ERP being unreachable is the likeliest failure, and it has to be
    // visible somewhere: the journal is where §45 says to look
    await insertAdmin("integration_logs", {
      integration_type: "STOCK_DAILY_SYNC",
      status: "FAILED",
      records_received: 0,
      records_inserted: 0,
      records_updated: 0,
      records_failed: 0,
      finished_at: new Date().toISOString(),
      error_message: message.slice(0, 400),
    }).catch(() => {});
    await notifySyncFailure(message.slice(0, 300));
    console.error("[cron/stock-sync] failed:", message);
    return NextResponse.json({ error: message.slice(0, 200) }, { status: 500 });
  }
}

/** §11 — created once, then kept in step with the ERP's own names. */
async function upsertWarehouses(rows: WarehousePlan[]) {
  const existing = await selectAdmin<{ apex_warehouse_code: string }[]>(
    "warehouses?select=apex_warehouse_code&limit=1000",
  );
  const known = new Set(existing.map((w) => w.apex_warehouse_code));
  const fresh = rows.filter((w) => !known.has(w.apex_warehouse_code));
  if (fresh.length > 0) await insertAdmin("warehouses", fresh);
}

/** The journal row id, when the sync wrote one. */
function stock_log(result: unknown): string {
  const log = (result as { log_id?: unknown } | null)?.log_id;
  return typeof log === "string" ? log : "—";
}

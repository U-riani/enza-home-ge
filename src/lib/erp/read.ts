import "server-only";
import { Client } from "pg";
import { SUPABASE_ROOT_CA } from "@/lib/erp/ca";
import type { ErpProduct, ErpQuantity, ErpWarehouse } from "@/lib/erp/plan";

/**
 * Reading the owner's ERP mirror (§3.1, §17).
 *
 * READ-ONLY, with a read-only login. That database is the other system's
 * record: §3.1 puts physical stock there and nothing the website does may
 * write back to it. There is no INSERT, UPDATE or DELETE anywhere in this
 * file, and the account it connects with does not hold the grants for one.
 *
 * Ships inert. Without the connection variables `ERP_READY` is false, the
 * cron answers that it is not configured and writes nothing — not even a
 * failed run in the integration journal, because a run that never started is
 * not a failure to report.
 */

/**
 * Trimmed, and that is not cosmetic.
 *
 * The owner's own `.env` has CRLF line endings. `dotenv` strips the `\r`,
 * which is why their test script connects — but a value pasted into a hosting
 * provider's environment UI, or read by anything that does not strip it,
 * carries the carriage return into the hostname and the failure reads
 * `getaddrinfo ENOTFOUND aws-1-ap-south-1.pooler.supabase.com`, with the
 * invisible character nowhere in the message. That cost a debugging round
 * here; it will not cost one in production.
 */
const env = (name: string) => process.env[name]?.trim() || undefined;

const HOST = env("ERP_DB_HOST");
const PORT = env("ERP_DB_PORT");
const NAME = env("ERP_DB_NAME");
const USER = env("ERP_DB_USER");
const PASSWORD = env("ERP_DB_PASSWORD");

export const ERP_READY = Boolean(HOST && PORT && NAME && USER && PASSWORD);

/**
 * Sizes, for the content import (owner's item 2, step 3).
 *
 * A separate connection from `readErp()` on purpose: the nightly stock sync
 * is proven and runs to a deadline, and adding a column to its query would
 * put the catalogue's content on the same critical path as its quantities.
 */
export type ErpVariantRow = {
  product_id: string;
  size: string | null;
  /** the ERP's own "these are the same product" key, if it carries one */
  master_product_id: string | null;
};

export async function readErpSizes(): Promise<ErpVariantRow[]> {
  if (!ERP_READY) throw new Error("ERP_NOT_CONFIGURED");
  const client = new Client({
    host: HOST,
    port: Number(PORT),
    database: NAME,
    user: USER,
    password: PASSWORD,
    ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
    connectionTimeoutMillis: 15_000,
    statement_timeout: 60_000,
    query_timeout: 60_000,
  });
  await client.connect();
  try {
    // `master_product_id` comes along because item 5 needs to know whether
    // the ERP already says which products are the same thing in another
    // size. Measuring that before designing a grouping key is the whole
    // lesson of step 0.
    const res = await client.query<ErpVariantRow>(
      `select product_id, size, master_product_id
         from public.enza_products
        where size is not null and btrim(size) <> ''
        order by product_id`,
    );
    return res.rows;
  } finally {
    await client.end().catch(() => {});
  }
}

export type ErpSnapshot = {
  warehouses: ErpWarehouse[];
  products: ErpProduct[];
  quantities: ErpQuantity[];
  readMs: number;
};

/**
 * One connection, three queries, then closed.
 *
 * A pool would be wrong here: this runs once a day in a function that is torn
 * down afterwards, and a pooled connection left open is a connection the ERP
 * has to keep for nobody.
 */
export async function readErp(): Promise<ErpSnapshot> {
  if (!ERP_READY) throw new Error("ERP_NOT_CONFIGURED");

  const started = Date.now();
  const client = new Client({
    host: HOST,
    port: Number(PORT),
    database: NAME,
    user: USER,
    password: PASSWORD,
    ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
    connectionTimeoutMillis: 15_000,
    statement_timeout: 60_000,
    // the cron has a ceiling of its own; this keeps a hung socket from eating it
    query_timeout: 60_000,
  });

  await client.connect();
  try {
    const warehouses = await client.query<ErpWarehouse>(
      `select warehouse_id, warehouse_name
         from public.enza_warehouses
        order by warehouse_id`,
    );
    const products = await client.query<ErpProduct>(
      `select product_id, barcode
         from public.enza_products
        order by product_id`,
    );
    // `live_qty` is numeric(18,4); cast to text in the database so no driver
    // or JSON step can turn it into a float on the way here
    const quantities = await client.query<ErpQuantity>(
      `select product_id, warehouse_id, live_qty::text as live_qty
         from public.live_quantities
        order by product_id, warehouse_id`,
    );
    return {
      warehouses: warehouses.rows,
      products: products.rows,
      quantities: quantities.rows,
      readMs: Date.now() - started,
    };
  } finally {
    await client.end().catch(() => {});
  }
}

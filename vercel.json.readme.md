# Why `0 1 * * *`

Vercel cron schedules are **UTC**. §17 asks for the daily stock
synchronisation at **05:00**, and the shop, its customers and its sales team
are all in Georgia (UTC+4) — so 05:00 Tbilisi is `01:00` UTC.

The job needs these in the Vercel project's environment, and ships inert
without them (the endpoint answers 503 `skipped` and writes nothing):

| variable | what it is |
|---|---|
| `CRON_SECRET` | any long random string. Vercel sends it as `Authorization: Bearer …` on a cron invocation, and the endpoint refuses everything else. |
| `ERP_DB_HOST` `ERP_DB_PORT` `ERP_DB_NAME` `ERP_DB_USER` `ERP_DB_PASSWORD` | the owner's read-only ERP login — the same five values as the `.env` beside their test script. |

The certificate is in the code (`src/lib/erp/ca.ts`): it is Supabase's public
root CA, and a file read with `fs` is the kind of thing that works locally and
is missing from a serverless bundle.

A run is visible in **/admin/integrations** either way — `apply_stock_sync`
writes the §45 journal entry itself, and a failure to even reach the ERP is
recorded there too.

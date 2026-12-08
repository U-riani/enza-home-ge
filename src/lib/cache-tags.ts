/**
 * Cache tags shared between the readers that fill Next's data cache and the
 * admin routes that have to empty it.
 *
 * Plain constants in a module of their own, with no `server-only`, so a route
 * handler and a fetch wrapper can both name the same string. A tag that is
 * spelled out twice is a tag that stops matching the day one of the two is
 * edited.
 */

/**
 * Every storefront read of Supabase carries this (see `readPage` in
 * `lib/supabase.ts`). Clearing it is what makes an edit in the panel show on
 * the shop at once instead of when the read's own timer runs out — and those
 * timers are long on purpose: the catalogue and the category tree are cached
 * for an hour, prices for five minutes.
 */
export const STOREFRONT_TAG = "storefront-data";

-- =====================================================================
-- 0025 — THE OUT-OF-STOCK MESSAGE, AS A SETTING
-- Enza Home Georgia · specification §29
--
-- „All products remain visible even if available quantity is zero. Instead
-- of normal price/Add to Cart, show a CONFIGURABLE message…"
--
-- It was three string literals in `src/lib/availability.ts`, so changing a
-- word needed a developer and a deploy. On 2026-10-22, 405 products show
-- that sentence — it is the pitch that turns an empty shelf into a lead,
-- and the person who should be writing it is the owner.
--
-- The values inserted here are EXACTLY what the site says today, so this
-- migration changes nothing on its own. The storefront reads them through
-- `v_public_settings`; a row that is missing, empty or whitespace falls back
-- to the same default in code, so a blank value can never leave 405 product
-- pages with an empty line.
--
-- `set_website_setting` only UPDATES — it raises UNKNOWN_SETTING for a key
-- that does not exist — which is why a new setting arrives by migration
-- rather than by someone typing a key into the admin screen.
--
-- NOT included here: the availability FILTER's label on the listing
-- („ადგილზე არ არის — შეკვეთით (405)"). That is a navigational vocabulary
-- shared with five other states, not the §29 message, and it is built at
-- import time.
-- =====================================================================

insert into public.website_settings (key, value, is_public, note) values
  ('stock.out_of_stock_label',
   to_jsonb('ადგილზე არ არის — შეკვეთა შესაძლებელია'::text), true,
   'Headline on a product whose shelf is empty (§29). Also used by made-to-order products, which say the same thing.'),
  ('stock.out_of_stock_note',
   to_jsonb('მიწოდების ვადას სალესი დაგიზუსტებთ'::text), true,
   'Second line, only when the ERP reports the shelf as empty (§29).'),
  ('stock.out_of_stock_short',
   to_jsonb('ადგილზე არ არის — შეკვეთით'::text), true,
   'Compact form on a product card, where there is room for one line (§29).')
on conflict (key) do nothing;

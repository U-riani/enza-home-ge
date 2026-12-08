-- =====================================================================
-- 0036 — English beside Georgian
--
-- Owner's request, 2026-11-19: GEO / ENG on the public site. The routing,
-- the switch and the English chrome shipped first (deploy
-- `enza-home-9d7evtkn3`, 2026-11-20); every page now answers at `/ka/...`
-- and `/en/...`. What `/en` still has no way of saying is the CATALOGUE:
-- a product's name, its subtitle, its description, its colour word, the
-- category it sits in, the rows of its specification table. All of that is
-- `_ka` and only `_ka`, so the English pages show Georgian text.
--
-- This migration gives every customer-visible Georgian column an English
-- sibling. It does nothing else.
--
-- ---------------------------------------------------------------------
-- THE CONTRACT, in three sentences
-- ---------------------------------------------------------------------
-- 1. NULL means „not translated yet", and the storefront falls back to the
--    Georgian. That is what keeps the English shop whole from the first day
--    rather than full of blanks: 250,000 characters of catalogue text will
--    not be translated in one sitting.
-- 2. A BLANK STRING IS REFUSED. `name_en = ''` is not „not translated", it
--    is an English name that renders as nothing — and because the reader
--    does `name_en ?? name_ka`, an empty string would WIN over the Georgian
--    and leave a product with no name at all. The check constraints below
--    make that state impossible in the database, not merely unlikely in the
--    code.
-- 3. Nothing is written here. Every new column is nullable with no default,
--    so no existing row is touched and no existing value changes. This is
--    additive, and `supabase/checks/0036_apply_and_verify.py` proves it by
--    fingerprinting every Georgian column before and after.
--
-- ---------------------------------------------------------------------
-- WHAT IS DELIBERATELY NOT HERE
-- ---------------------------------------------------------------------
-- · `seo_title` / `seo_description` / `material` — empty on all 3,204
--   visible products (measured 2026-11-19). There is nothing to translate
--   and nothing to add a sibling for.
-- · `staging.products` and `apply_product_master` — the Excel importer has
--   no English column to carry yet. It gets one together with the admin
--   screen that types English in (phase 3), so that the importer and the
--   form that feeds it change in the same step.
-- · `website_settings` — the owner's out-of-stock wording lives there as a
--   JSON value, not a text column, so „English wording" is a decision about
--   the shape of that value rather than a column. Flagged, not guessed at.
-- · indexes — English search is phase 4 and will need the same decision
--   Georgian search has not taken either (no trigram index exists today, by
--   choice: the catalogue is 3,204 rows and ILIKE with a limit is enough).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. products — the six fields a customer reads on a card and a page
-- ---------------------------------------------------------------------
alter table public.products
  add column if not exists name_en        text,
  add column if not exists subtitle_en    text,
  add column if not exists description_en text,
  add column if not exists features_en    text[],
  add column if not exists colour_en      text,
  add column if not exists badge_en       text;

comment on column public.products.name_en is
  'English product name. NULL = not translated; the storefront shows name_ka. Never blank — see constraint products_english_not_blank.';
comment on column public.products.subtitle_en is
  'English subtitle. NULL = not translated; falls back to subtitle_ka.';
comment on column public.products.description_en is
  'English description. NULL = not translated; falls back to description_ka.';
comment on column public.products.features_en is
  'English feature lines. NULL = not translated; falls back to features_ka. Nullable (features_ka is not) precisely so that „no English" and „English, deliberately empty" are different states.';
comment on column public.products.colour_en is
  'English colour word. NULL = not translated; falls back to colour_ka.';
comment on column public.products.badge_en is
  'English badge. NULL = not translated; falls back to badge_ka.';

alter table public.products
  drop constraint if exists products_english_not_blank;
alter table public.products
  add constraint products_english_not_blank check (
    (name_en        is null or length(btrim(name_en))        > 0) and
    (subtitle_en    is null or length(btrim(subtitle_en))    > 0) and
    (description_en is null or length(btrim(description_en)) > 0) and
    (colour_en      is null or length(btrim(colour_en))      > 0) and
    (badge_en       is null or length(btrim(badge_en))       > 0) and
    -- a blank line in a feature list draws an empty bullet
    (features_en    is null or not ('' = any(features_en)))
  );

-- ---------------------------------------------------------------------
-- 2. product_categories — the menu, the breadcrumb, the sidebar
--
-- The ERP mirror already holds these in English (`category_name` is 100%
-- English — measured in `src/lib/erp/content-plan.ts`), so this is the one
-- column that can be filled from a source the business already owns.
-- ---------------------------------------------------------------------
alter table public.product_categories
  add column if not exists label_en text;

comment on column public.product_categories.label_en is
  'English category label. NULL = not translated; falls back to label_ka. The ERP''s own category_name is English and is the intended source.';

alter table public.product_categories
  drop constraint if exists product_categories_label_en_not_blank;
alter table public.product_categories
  add constraint product_categories_label_en_not_blank
  check (label_en is null or length(btrim(label_en)) > 0);

-- ---------------------------------------------------------------------
-- 3. product_attributes — the specification table
--
-- 12,366 rows, but only 73 distinct Georgian KEYS and 328 distinct Georgian
-- VALUES: the other 1,275 distinct values are numbers and dimensions that
-- need no translation at all. Keyed per row rather than per distinct string
-- because that is where the value lives; a dictionary over the 73 keys is
-- how it will be filled.
-- ---------------------------------------------------------------------
alter table public.product_attributes
  add column if not exists key_en   text,
  add column if not exists value_en text;

comment on column public.product_attributes.key_en is
  'English name of the measurement or property. NULL = not translated; falls back to key_ka.';
comment on column public.product_attributes.value_en is
  'English value. NULL = not translated; falls back to value_ka — which is right for the 1,275 numeric values that are the same in both languages.';

alter table public.product_attributes
  drop constraint if exists product_attributes_english_not_blank;
alter table public.product_attributes
  add constraint product_attributes_english_not_blank check (
    (key_en   is null or length(btrim(key_en))   > 0) and
    (value_en is null or length(btrim(value_en)) > 0)
  );

-- ---------------------------------------------------------------------
-- 4. product_colors — the swatch names under the gallery
-- ---------------------------------------------------------------------
alter table public.product_colors
  add column if not exists name_en text;

comment on column public.product_colors.name_en is
  'English colour name. NULL = not translated; falls back to name_ka.';

alter table public.product_colors
  drop constraint if exists product_colors_name_en_not_blank;
alter table public.product_colors
  add constraint product_colors_name_en_not_blank
  check (name_en is null or length(btrim(name_en)) > 0);

-- ---------------------------------------------------------------------
-- 5. promotions — the campaign strip above the header
--
-- The view is the only way the storefront sees this table (RLS lets anon
-- read a live campaign, and the view is what the code asks for), so the two
-- new columns have to be added to it as well or they would exist and be
-- unreachable. Appended at the END of the select list: `create or replace
-- view` may add columns, but only there.
-- ---------------------------------------------------------------------
alter table public.promotions
  add column if not exists title_en text,
  add column if not exists body_en  text;

comment on column public.promotions.title_en is
  'English campaign title. NULL = not translated; falls back to title_ka.';
comment on column public.promotions.body_en is
  'English campaign body. NULL = not translated; falls back to body_ka.';

alter table public.promotions
  drop constraint if exists promotions_english_not_blank;
alter table public.promotions
  add constraint promotions_english_not_blank check (
    (title_en is null or length(btrim(title_en)) > 0) and
    (body_en  is null or length(btrim(body_en))  > 0)
  );

create or replace view public.v_active_promotions
  with (security_invoker = true) as
select code, title_ka, body_ka, discount_percent, discount_amount, placements,
       title_en, body_en
from public.promotions
where is_active
  and (starts_at is null or starts_at <= now())
  and (ends_at   is null or ends_at   >= now());

comment on view public.v_active_promotions is
  'Promotions that are live right now. A campaign outside its window simply is not here. Carries both languages; NULL English falls back to Georgian in the reader.';

-- ---------------------------------------------------------------------
-- 6. RLS needs nothing
--
-- Every policy on these tables is row-level and column-agnostic — products
-- are readable when `is_visible and is_active`, a campaign while it is
-- running — so a new column on a readable row is readable, and a new column
-- on a hidden row stays hidden. There are no column-level grants in this
-- database to extend.
-- ---------------------------------------------------------------------

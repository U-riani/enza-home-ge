-- ERP source completion: compatible with sync_enza_catalog.py.
-- Price schema is inferred from the script, not a verified exact source DDL.
-- Apply after 0054, on ENZA only. No website-owned tables are modified.
BEGIN;

ALTER TABLE public.enza_products
    ALTER COLUMN attributes SET DEFAULT '[]'::jsonb;

CREATE TABLE public.products_prices (
    product_id text PRIMARY KEY REFERENCES public.enza_products(product_id),
    initial_price numeric,
    sales_price numeric,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.products_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.products_prices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.products_prices TO service_role;

-- The existing Python script omits updated_at and only upserts changed rows.
CREATE FUNCTION public.enza_erp_source_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enza_erp_source_touch_updated_at() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER enza_erp_touch_updated_at
BEFORE UPDATE ON public.enza_products
FOR EACH ROW EXECUTE FUNCTION public.enza_erp_source_touch_updated_at();

CREATE TRIGGER enza_erp_touch_updated_at
BEFORE UPDATE ON public.enza_warehouses
FOR EACH ROW EXECUTE FUNCTION public.enza_erp_source_touch_updated_at();

CREATE TRIGGER enza_erp_touch_updated_at
BEFORE UPDATE ON public.products_prices
FOR EACH ROW EXECUTE FUNCTION public.enza_erp_source_touch_updated_at();

CREATE TRIGGER enza_erp_touch_updated_at
BEFORE UPDATE ON public.live_quantities
FOR EACH ROW EXECUTE FUNCTION public.enza_erp_source_touch_updated_at();

-- Warehouse directory from the previously validated company mirror export.
-- The sync script checks these rows but never inserts them.
INSERT INTO public.enza_warehouses (warehouse_id, warehouse_name) VALUES
    ('1610050100', 'საწყობი - Enza Home Agmashenebeli'),
    ('1610050200', 'საწყობი - Enza Home East Point'),
    ('1610050300', 'საწყობი - Enza Home City Mall'),
    ('1610050400', 'საწყობი - Enza Home Grand Mall'),
    ('1610051100', 'საწყობი - Enza Home Agmashenebeli საწყობი'),
    ('1610888600', 'საწყობი - General Lilo'),
    ('1611050000', 'საქონელი გზაში - Enza Home'),
    ('1612050000', 'დროებითი საწყობი ინვენარიზაციისთვის - Enza Home Lilo'),
    ('1612050100', 'დროებითი საწყობი ინვენარიზაციისთვის - Enza Home Agmashenebeli'),
    ('1612050200', 'დროებითი საწყობი ინვენარიზაციისთვის - Enza Home East Point'),
    ('1612050300', 'დროებითი საწყობი ინვენარიზაციისთვის - Enza Home City Mall'),
    ('1612050400', 'დროებითი საწყობი ინვენარიზაციისთვის - Enza Home Grand Mall')
ON CONFLICT (warehouse_id) DO NOTHING;

COMMIT;

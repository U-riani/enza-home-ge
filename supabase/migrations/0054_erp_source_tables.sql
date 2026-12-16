-- ERP-owned source tables. No modification of existing website-owned data.
-- Apply only to the intended ENZA website database, not the company mirror.
BEGIN;

CREATE TABLE public.enza_products (
    product_id text PRIMARY KEY,
    master_product_id text,
    producer_id text NOT NULL,
    producer_name text,
    barcode text,
    internal_code text,
    secondary_barcode text,
    product_name text,
    product_name_en text,
    product_name_ge text,
    category_id text,
    category_name text,
    brand_id integer,
    brand_name text,
    size text,
    color text,
    gender text,
    quality text,
    product_status text,
    vat numeric,
    net_weight numeric,
    gross_weight numeric,
    capacity numeric,
    pack_count integer,
    package_count integer,
    unit_name text,
    description text,
    annotation text,
    extra text,
    guarantee_days integer,
    attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_enza_products_barcode ON public.enza_products (barcode);
CREATE INDEX idx_enza_products_producer ON public.enza_products (producer_id);

CREATE TABLE public.enza_warehouses (
    warehouse_id text PRIMARY KEY,
    warehouse_name text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.live_quantities (
    product_id text NOT NULL,
    warehouse_id text NOT NULL,
    live_qty numeric NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (product_id, warehouse_id)
);

CREATE INDEX idx_live_quantities_warehouse ON public.live_quantities (warehouse_id);

ALTER TABLE public.enza_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enza_warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_quantities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.enza_products, public.enza_warehouses, public.live_quantities
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE public.enza_products, public.enza_warehouses, public.live_quantities
    TO service_role;

COMMIT;

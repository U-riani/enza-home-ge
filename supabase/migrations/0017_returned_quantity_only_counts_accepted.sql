-- =====================================================================
-- 0017 — a rejected return is not a return
-- Enza Home Georgia · specification §41, §42, §25
--
-- `v_order_item_returns` filters the return's status inside a LEFT JOIN:
--
--     left join public.returns rt
--            on rt.id = ri.return_id
--           and rt.status in ('ACCEPTED', 'COMPLETED')
--
-- A LEFT JOIN condition cannot remove a row — it only leaves `rt` null. So
-- `sum(ri.quantity)` still counts the lines of a REJECTED return, which
-- `return_status_known` explicitly allows. The consequences, both silent:
--
--   · the admin screen reports goods as returned that were refused, and
--     offers less than the customer may still send back (§41);
--   · §25 editing reads this view for its floor, so a rejected return
--     would block a reduction the order should accept.
--
-- `edit_order_items`'s own BELOW_RETURNED_QUANTITY guard uses an inner join
-- and was always right; this makes the view agree with it. Nothing in
-- production is affected today — no screen can reject a return, so no
-- REJECTED row exists — which is precisely why it was worth fixing before
-- one does.
-- =====================================================================

create or replace view public.v_order_item_returns
  with (security_invoker = true) as
select
  oi.id as order_item_id,
  oi.order_id,
  oi.sku_at_purchase,
  oi.product_name_at_purchase,
  oi.quantity                                                       as ordered_quantity,
  coalesce(sum(ri.quantity) filter (where rt.id is not null), 0)::int as returned_quantity,
  (oi.quantity - coalesce(sum(ri.quantity) filter (where rt.id is not null), 0))::int
                                                                    as returnable_quantity,
  oi.unit_price_at_purchase
from public.order_items oi
left join public.return_items ri on ri.order_item_id = oi.id
left join public.returns rt on rt.id = ri.return_id
                           and rt.status in ('ACCEPTED', 'COMPLETED')
where oi.status = 'ACTIVE'
group by oi.id;

comment on view public.v_order_item_returns is
  'Per-line return position (§41). Counts only ACCEPTED and COMPLETED returns; a REJECTED one leaves the line fully returnable.';

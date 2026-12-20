-- MELA 0072: Add 'used' movement type for raw-material consumption.
--
-- Service providers (furniture, woodwork, metalwork) purchase raw materials
-- (MDF, glass, metal sheet) as physical stock but do not sell them directly.
-- When they complete a job they consume some of that stock. This 'used' type
-- lets them record material consumption linked to a job via the reason field,
-- without it being classified as a sale or a manual adjustment.
--
-- Change: extend the movement_type check constraint on inventory_movements to
-- include 'used'. The adjust_stock() RPC already accepts any movement_type
-- that passes the constraint, so no RPC change is needed.
-- ───────────────────────────────────────────────────────────────────────────

alter table public.inventory_movements
  drop constraint if exists inventory_movements_movement_type_check;

alter table public.inventory_movements
  add constraint inventory_movements_movement_type_check
  check (movement_type in ('purchase','sale','adjustment','return','damaged','used'));

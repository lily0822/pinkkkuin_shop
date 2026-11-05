alter table public.community_livestream_orders
  add column if not exists gacha_result_image_url text,
  add column if not exists gacha_result_image_public_id text;

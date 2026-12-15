begin;

-- 一般購物車結帳（create_storefront_order）比照 LINE 預購視窗那支
-- registration wrapper（202612160001）：規格顯示開關關掉的規格，一樣
-- 擋下整單。這支函式在不同環境可能已經有安裝專屬的出貨規則差異
-- （見 202612090003 開頭那段註解），所以沿用同一支 migration 的做法，
-- 用 pg_get_functiondef 讀出「目前這個環境實際部署的版本」，只在
-- 文字層級動「規格存在性檢查」那一小段，不要整支用這個檔案裡的版本
-- 蓋過去，避免不小心把其他環境自己疊加的客製規則蓋掉。
do $patch$
declare
  definition text := pg_get_functiondef('public.create_storefront_order(jsonb)'::regprocedure);
  validation text := $fragment$if not found or variant_record.status <> 'active' then
        raise exception '商品規格目前無法購買，請重新確認購物車。' using errcode = 'P0001';
      end if;$fragment$;
  validation_with_visible text := $fragment$if not found or variant_record.status <> 'active' then
        raise exception '商品規格目前無法購買，請重新確認購物車。' using errcode = 'P0001';
      end if;

      if variant_record.is_visible = false then
        raise exception '商品規格目前無法購買，請重新確認購物車。' using errcode = 'P0001';
      end if;$fragment$;
begin
  if strpos(definition, validation_with_visible) > 0 then
    return;
  end if;
  if (length(definition) - length(replace(definition, validation, ''))) <> length(validation) then
    raise exception 'Unexpected create_storefront_order variant validation definition';
  end if;
  definition := replace(definition, validation, validation_with_visible);
  execute definition;
end;
$patch$;

revoke execute on function public.create_storefront_order(jsonb) from public, anon, authenticated;
grant execute on function public.create_storefront_order(jsonb) to service_role;

commit;

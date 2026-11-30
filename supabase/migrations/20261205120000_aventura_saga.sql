-- Assets de saga: entradas com a mesma chave (ex.: "saga:sino-de-vel:badalo") são uma coisa só no Cenário, venham
-- de qual aventura vierem. Importar outra história da saga só liga a entrada à campanha e acrescenta a etiqueta.
create or replace function public.import_adventure(p_campaign uuid, p_adventure text, p_entries jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_space uuid;
  v_tag text := 'aventura:' || p_adventure;
  v_entry jsonb;
  v_key text;
  v_existing uuid;
  v_count integer := 0;
begin
  if v_user is null or not private.is_campaign_master(p_campaign, v_user) then
    raise exception 'Só o mestre leva uma aventura para a campanha.' using errcode = '42501';
  end if;
  if p_adventure is null or p_adventure !~ '^[a-z0-9-]{1,40}$' then
    raise exception 'Aventura inválida.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_entries) <> 'array' or jsonb_array_length(p_entries) > 200 then
    raise exception 'Entradas inválidas.' using errcode = '22023';
  end if;
  select space_id into v_space from public.campaigns where id = p_campaign;
  update public.campaigns set adventure_id = p_adventure where id = p_campaign;

  for v_entry in select * from jsonb_array_elements(p_entries) loop
    v_key := v_entry ->> 'key';
    -- Chave local ("item:lanterna") só vale dentro da mesma aventura; chave de saga vale para todas.
    select id into v_existing from public.compendium_entries
      where space_id = v_space and data ->> 'aventuraChave' = v_key
        and (v_key like 'saga:%' or v_tag = any (tags))
      limit 1;
    if v_existing is not null then
      update public.compendium_entries
        set campaign_ids = array(select distinct unnest(campaign_ids || p_campaign)),
            tags = case when v_tag = any (tags) then tags else tags || v_tag end
        where id = v_existing;
      continue;
    end if;
    insert into public.compendium_entries (space_id, number, kind, name, summary, body, icon, color, data, tags, revealed, created_by, campaign_ids)
    values (
      v_space,
      private.next_asset_number(v_space),
      v_entry ->> 'kind',
      left(btrim(v_entry ->> 'name'), 80),
      left(coalesce(v_entry ->> 'summary', ''), 300),
      left(coalesce(v_entry ->> 'body', ''), 20000),
      private.clean_icon(v_entry ->> 'icon'),
      private.clean_color(v_entry ->> 'color', '#9b9ba5'),
      coalesce(v_entry -> 'data', '{}'::jsonb) || jsonb_build_object('aventura', p_adventure, 'aventuraChave', v_key),
      array[v_tag],
      false,
      v_user,
      array[p_campaign]
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

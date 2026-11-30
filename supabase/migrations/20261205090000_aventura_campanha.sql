-- Aventura levada para uma campanha: a campanha lembra de qual aventura veio (o roteiro do mestre é lido do app)
-- e os personagens, itens e lugares da aventura viram entradas do compêndio do Cenário, ligadas à campanha.

-- Correção de segurança: para quem não é da campanha, campaign_role é nulo e "nulo = 'mestre'" também era nulo;
-- "if not private.is_campaign_master(...)" não barrava. Agora é sempre verdadeiro ou falso.
create or replace function private.is_campaign_master(p_campaign uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.campaign_role(p_campaign, p_user) = 'mestre', false)
$$;

alter table public.campaigns add column adventure_id text check (adventure_id is null or adventure_id ~ '^[a-z0-9-]{1,40}$');

-- p_entries: [{ key, kind, name, summary, body, icon, color, data }]. Entradas que já vieram desta aventura
-- (mesma chave) não se repetem: só passam a fazer parte da campanha. Devolve quantas foram criadas.
create function public.import_adventure(p_campaign uuid, p_adventure text, p_entries jsonb)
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
    select id into v_existing from public.compendium_entries
      where space_id = v_space and v_tag = any (tags) and data ->> 'aventuraChave' = v_key limit 1;
    if v_existing is not null then
      update public.compendium_entries set campaign_ids = array(select distinct unnest(campaign_ids || p_campaign)) where id = v_existing;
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

revoke execute on function public.import_adventure(uuid, text, jsonb) from public, anon;
grant execute on function public.import_adventure(uuid, text, jsonb) to authenticated;

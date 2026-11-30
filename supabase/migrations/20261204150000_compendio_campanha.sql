-- Compêndio da campanha (um recorte do compêndio do Cenário), origem dos pacotes importados, criar ficha a partir
-- de um token e pôr um personagem específico no mapa.

-- Em quais campanhas a entrada está (tudo da campanha é do Cenário; nem tudo do Cenário está na campanha).
alter table public.compendium_entries add column campaign_ids uuid[] not null default '{}';
-- De qual pacote veio (para avisar quando o mesmo pacote for importado de novo).
alter table public.compendium_entries add column source_pack_id uuid references public.packs (id) on delete set null;

create or replace function public.import_pack(p_pack uuid, p_space uuid, p_entries uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_count integer := 0;
  r record;
begin
  if not private.can_manage_compendium(p_space, v_user) then
    raise exception 'Você não cuida do compêndio deste Cenário.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.packs where id = p_pack and (owner_id = v_user or is_public or owner_id is null)) then
    raise exception 'Pacote não encontrado.' using errcode = '22023';
  end if;
  for r in select * from public.compendium_entries where pack_id = p_pack and (p_entries is null or id = any (p_entries)) order by number loop
    insert into public.compendium_entries (space_id, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, revealed, created_by, source_pack_id)
    values (p_space, private.next_asset_number(p_space), r.kind, r.name, r.summary, r.body, r.image_url, r.image_credit, r.icon, r.color, r.data, r.tags, false, v_user, p_pack);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Pôr ou tirar entradas de uma campanha (o mestre dela, ou quem cuida do compêndio).
create function public.set_entry_campaign(p_entry uuid, p_campaign uuid, p_in boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.compendium_entries;
begin
  select * into v_entry from public.compendium_entries where id = p_entry;
  if v_entry.id is null or v_entry.space_id is distinct from (select space_id from public.campaigns where id = p_campaign) then
    raise exception 'Entrada não encontrada nesta campanha.' using errcode = '22023';
  end if;
  if not private.is_campaign_master(p_campaign, (select auth.uid())) and not private.can_manage_compendium(v_entry.space_id, (select auth.uid())) then
    raise exception 'Só o mestre mexe no compêndio da campanha.' using errcode = '42501';
  end if;
  update public.compendium_entries set
    campaign_ids = case when p_in then array(select distinct unnest(campaign_ids || p_campaign)) else array_remove(campaign_ids, p_campaign) end
  where id = p_entry;
end;
$$;

-- Ligar um token do mapa a uma ficha (ex.: o lobo criado na hora ganha ficha de NPC).
create function public.link_token_character(p_token uuid, p_character uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_tokens where id = p_token);
begin
  perform private.require_master(v_campaign, 'Só o mestre liga fichas aos tokens.');
  if p_character is not null and not exists (select 1 from public.characters where id = p_character and campaign_id = v_campaign) then
    raise exception 'Ficha não encontrada nesta campanha.' using errcode = '22023';
  end if;
  update public.map_tokens set character_id = p_character, updated_at = now() where id = p_token;
end;
$$;

-- Um personagem específico no mapa (em vez de todos de uma vez).
create function public.add_character_token(p_scene uuid, p_character uuid, p_x real, p_y real) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_char public.characters;
  v_id uuid;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe fichas no mapa.');
  select * into v_char from public.characters where id = p_character and campaign_id = v_campaign;
  if v_char.id is null then
    raise exception 'Personagem não encontrado.' using errcode = '22023';
  end if;
  insert into public.map_tokens (campaign_id, scene_id, character_id, label, color, x, y, hidden)
  values (v_campaign, p_scene, v_char.id, left(v_char.name, 40), v_char.color, coalesce(p_x, 0), coalesce(p_y, 0), v_char.kind = 'npc' and not v_char.revealed)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.set_entry_campaign(uuid, uuid, boolean), public.link_token_character(uuid, uuid), public.add_character_token(uuid, uuid, real, real) from public, anon;
grant execute on function public.set_entry_campaign(uuid, uuid, boolean), public.link_token_character(uuid, uuid), public.add_character_token(uuid, uuid, real, real) to authenticated;

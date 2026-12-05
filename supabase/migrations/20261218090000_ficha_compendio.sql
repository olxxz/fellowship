-- Ficha ↔ compêndio: um personagem de campanha pode estar ligado a uma entrada do compêndio (personagem ou
-- criatura). Ligados, nome, imagem e cor andam juntos: mudou num lado, muda no outro. Uma entrada pode ter uma ficha
-- por campanha (o mesmo NPC em duas campanhas).

alter table public.characters add column entry_id uuid references public.compendium_entries (id) on delete set null;
create unique index characters_entry_per_campaign on public.characters (campaign_id, entry_id) where entry_id is not null;
-- Sem permissão de escrita direta na coluna (só pelas funções abaixo).

-- Ficha → entrada (e entrada → fichas). pg_trigger_depth evita o vaivém (um gatilho disparando o outro).
create function private.sync_character_to_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 or new.entry_id is null then return new; end if;
  if new.name is distinct from old.name or new.portrait_url is distinct from old.portrait_url or new.color is distinct from old.color then
    update public.compendium_entries
    set name = new.name, image_url = new.portrait_url, color = new.color, updated_at = now()
    where id = new.entry_id and (name, image_url, color) is distinct from (new.name, new.portrait_url, new.color);
  end if;
  return new;
end;
$$;
create trigger sync_character_to_entry after update on public.characters for each row execute function private.sync_character_to_entry();

create function private.sync_entry_to_characters() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;
  if new.name is distinct from old.name or new.image_url is distinct from old.image_url or new.color is distinct from old.color then
    update public.characters
    set name = new.name, portrait_url = new.image_url, color = new.color
    where entry_id = new.id and (name, portrait_url, color) is distinct from (new.name, new.image_url, new.color);
  end if;
  return new;
end;
$$;
create trigger sync_entry_to_characters after update on public.compendium_entries for each row execute function private.sync_entry_to_characters();

-- Liga (ou desliga, com p_entry null) a ficha a uma entrada do mesmo Cenário. O mestre da campanha, ou quem cuida do
-- compêndio. Ao ligar, a ficha passa a ter o nome, a imagem e a cor da entrada.
create function public.link_character_entry(p_character uuid, p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_space uuid;
  v_entry public.compendium_entries;
begin
  select c.campaign_id, k.space_id into v_campaign, v_space from public.characters c join public.campaigns k on k.id = c.campaign_id where c.id = p_character;
  if v_campaign is null then
    raise exception 'Personagem não encontrado.' using errcode = '22023';
  end if;
  if not (private.is_campaign_master(v_campaign, v_user) or private.can_manage_compendium(v_space, v_user)) then
    raise exception 'Só o mestre liga a ficha ao compêndio.' using errcode = '42501';
  end if;
  if p_entry is null then
    update public.characters set entry_id = null where id = p_character;
    return;
  end if;
  select * into v_entry from public.compendium_entries where id = p_entry;
  if v_entry.id is null or v_entry.space_id is distinct from v_space or v_entry.kind not in ('personagem', 'criatura') then
    raise exception 'Escolha um personagem ou criatura do compêndio deste Cenário.' using errcode = '22023';
  end if;
  if exists (select 1 from public.characters where campaign_id = v_campaign and entry_id = p_entry and id <> p_character) then
    raise exception 'Essa entrada já tem uma ficha nesta campanha.' using errcode = '23505';
  end if;
  update public.characters set entry_id = p_entry, name = v_entry.name, portrait_url = v_entry.image_url, color = v_entry.color where id = p_character;
end;
$$;

-- Cria a entrada do compêndio a partir da ficha (personagem; revelada se a ficha é de jogador ou já revelada) e liga.
create function public.create_entry_from_character(p_character uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_char public.characters;
  v_space uuid;
  v_id uuid;
begin
  select c.* into v_char from public.characters c where c.id = p_character;
  if v_char.id is null then
    raise exception 'Personagem não encontrado.' using errcode = '22023';
  end if;
  select space_id into v_space from public.campaigns where id = v_char.campaign_id;
  if not (private.is_campaign_master(v_char.campaign_id, v_user) or private.can_manage_compendium(v_space, v_user)) then
    raise exception 'Só o mestre põe a ficha no compêndio.' using errcode = '42501';
  end if;
  if v_char.entry_id is not null then
    return v_char.entry_id;
  end if;
  insert into public.compendium_entries (space_id, number, kind, name, summary, image_url, color, revealed, created_by, campaign_ids)
  values (
    v_space, private.next_asset_number(v_space), 'personagem', v_char.name,
    case when v_char.kind = 'pc' then 'Personagem de jogador' else '' end,
    v_char.portrait_url, v_char.color, v_char.kind = 'pc' or v_char.revealed, v_user, array[v_char.campaign_id]
  )
  returning id into v_id;
  update public.characters set entry_id = v_id where id = p_character;
  return v_id;
end;
$$;

revoke execute on function public.link_character_entry(uuid, uuid), public.create_entry_from_character(uuid) from public, anon;
grant execute on function public.link_character_entry(uuid, uuid), public.create_entry_from_character(uuid) to authenticated;
revoke execute on function private.sync_character_to_entry(), private.sync_entry_to_characters() from public, anon, authenticated;

-- Grupos e instituições: no compêndio, "grupo" (o grupo de aventureiros, uma tripulação) e "faccao" (facção ou
-- instituição: guilda, igreja, reino) têm membros. Cada membro é um personagem de campanha do Cenário ou uma entrada
-- do compêndio (um NPC que só existe lá), com um papel opcional ("líder"). Na Mesa, &Grupo mira os personagens dele.

alter table public.compendium_entries drop constraint compendium_entries_kind_check;
alter table public.compendium_entries add constraint compendium_entries_kind_check
  check (kind in ('personagem', 'criatura', 'item', 'arma', 'armadura', 'magia', 'habilidade', 'pericia', 'vantagem', 'local', 'faccao', 'grupo', 'nota', 'documento'));

create table public.entry_members (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.compendium_entries (id) on delete cascade,
  -- Repetido da entrada: a leitura (RLS) e o tempo real filtram pelo Cenário.
  space_id uuid not null references public.spaces (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  member_entry_id uuid references public.compendium_entries (id) on delete cascade,
  role text check (char_length(role) <= 40),
  created_at timestamptz not null default now(),
  check ((character_id is null) <> (member_entry_id is null)),
  unique (entry_id, character_id),
  unique (entry_id, member_entry_id)
);
create index entry_members_entry on public.entry_members (entry_id);
create index entry_members_space on public.entry_members (space_id);
create index entry_members_character on public.entry_members (character_id);

alter table public.entry_members enable row level security;
-- Vê quem vê a entrada e o membro (as consultas abaixo passam pela leitura de cada tabela): um NPC escondido não
-- aparece nem como "alguém" na lista.
create policy "membros: quem vê a entrada e o membro" on public.entry_members for select to authenticated using (
  private.is_space_member(space_id, (select auth.uid()))
  and exists (select 1 from public.compendium_entries e where e.id = entry_id)
  and (character_id is null or exists (select 1 from public.characters c where c.id = character_id))
  and (member_entry_id is null or exists (select 1 from public.compendium_entries m where m.id = member_entry_id))
);
revoke all on public.entry_members from anon, authenticated;
grant select on public.entry_members to authenticated;

-- Põe um membro (personagem ou entrada). Só quem cuida do compêndio do Cenário. Devolve o id.
create function public.add_entry_member(p_entry uuid, p_character uuid, p_member_entry uuid, p_role text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_space uuid;
  v_kind text;
  v_role text := nullif(btrim(coalesce(p_role, '')), '');
  v_id uuid;
begin
  select space_id, kind into v_space, v_kind from public.compendium_entries where id = p_entry;
  if v_space is null then
    raise exception 'Entrada não encontrada no Cenário.' using errcode = '22023';
  end if;
  if not private.can_manage_compendium(v_space, v_user) then
    raise exception 'Só quem cuida do compêndio mexe nos membros.' using errcode = '42501';
  end if;
  if v_kind not in ('grupo', 'faccao') then
    raise exception 'Só grupos e facções têm membros.' using errcode = '22023';
  end if;
  if (p_character is null) = (p_member_entry is null) then
    raise exception 'Escolha um personagem ou uma entrada.' using errcode = '22023';
  end if;
  if char_length(coalesce(v_role, '')) > 40 then
    raise exception 'O papel vai até 40 caracteres.' using errcode = '22023';
  end if;
  if p_character is not null and not exists (
    select 1 from public.characters c join public.campaigns k on k.id = c.campaign_id where c.id = p_character and k.space_id = v_space
  ) then
    raise exception 'Esse personagem não é deste Cenário.' using errcode = '22023';
  end if;
  if p_member_entry is not null and (p_member_entry = p_entry or not exists (
    select 1 from public.compendium_entries m where m.id = p_member_entry and m.space_id = v_space and m.kind in ('personagem', 'criatura', 'grupo', 'faccao')
  )) then
    raise exception 'Membro: um personagem, criatura, grupo ou facção deste Cenário (não a própria entrada).' using errcode = '22023';
  end if;
  if (select count(*) from public.entry_members where entry_id = p_entry) >= 200 then
    raise exception 'Chegou a 200 membros.' using errcode = '22023';
  end if;
  insert into public.entry_members (entry_id, space_id, character_id, member_entry_id, role)
  values (p_entry, v_space, p_character, p_member_entry, v_role)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Já é membro.' using errcode = '23505';
  end if;
  return v_id;
end;
$$;

create function public.set_entry_member_role(p_id uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_space uuid;
  v_role text := nullif(btrim(coalesce(p_role, '')), '');
begin
  select space_id into v_space from public.entry_members where id = p_id;
  if v_space is null then return; end if;
  if not private.can_manage_compendium(v_space, (select auth.uid())) then
    raise exception 'Só quem cuida do compêndio mexe nos membros.' using errcode = '42501';
  end if;
  if char_length(coalesce(v_role, '')) > 40 then
    raise exception 'O papel vai até 40 caracteres.' using errcode = '22023';
  end if;
  update public.entry_members set role = v_role where id = p_id;
end;
$$;

create function public.remove_entry_member(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_space uuid;
begin
  select space_id into v_space from public.entry_members where id = p_id;
  if v_space is null then return; end if;
  if not private.can_manage_compendium(v_space, (select auth.uid())) then
    raise exception 'Só quem cuida do compêndio mexe nos membros.' using errcode = '42501';
  end if;
  delete from public.entry_members where id = p_id;
end;
$$;

revoke execute on function public.add_entry_member(uuid, uuid, uuid, text), public.set_entry_member_role(uuid, text), public.remove_entry_member(uuid) from public, anon;
grant execute on function public.add_entry_member(uuid, uuid, uuid, text), public.set_entry_member_role(uuid, text), public.remove_entry_member(uuid) to authenticated;

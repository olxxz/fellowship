-- Peças do Cenário: as imagens que o grupo sobe na Forja e viram peças do editor de mapas (um token, um baú, uma
-- textura de objeto), com estados (outra imagem), volumes (o que bloqueia a luz, entre que alturas) e luz. Quem cuida
-- do compêndio do Cenário cria, edita e apaga; os membros veem e usam nos mapas.
--
-- data (o mesmo formato das peças do catálogo, lib/map/paint/pieces.ts):
--   { "height": n, "tint": n, "light": {…} | null, "volumes": [ … ],
--     "states": [ { "id": "padrao", "label": "…", "url": "https://…", "volumes"?: [ … ], "light"?: {…} | null } ] }
-- A primeira imagem é a do primeiro estado.

create table public.map_pieces (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null check (kind in ('objeto', 'arvore', 'estrutura', 'detalhe')),
  -- Largura da imagem, em quadrados da grade.
  size real not null check (size between 0.1 and 20),
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 65536),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index map_pieces_space_idx on public.map_pieces (space_id, name);

alter table public.map_pieces enable row level security;
create policy "peças: os membros do Cenário veem" on public.map_pieces
  for select to authenticated using (private.is_space_member(space_id, (select auth.uid())));
revoke all on public.map_pieces from anon, authenticated;
grant select on public.map_pieces to authenticated;

-- Criar (p_id nulo) ou atualizar uma peça. Os estados precisam de pelo menos uma imagem.
create function public.save_map_piece(p_id uuid, p_space uuid, p_name text, p_kind text, p_size real, p_data jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_space uuid := p_space;
begin
  if p_id is not null then
    select space_id into v_space from public.map_pieces where id = p_id;
    if v_space is null then
      raise exception 'Peça não encontrada.' using errcode = '22023';
    end if;
  end if;
  if v_space is null or not private.can_manage_compendium(v_space, v_user) then
    raise exception 'Só quem cuida do compêndio do Cenário cria peças.' using errcode = '42501';
  end if;
  if coalesce(jsonb_typeof(p_data -> 'states'), '') <> 'array' or jsonb_array_length(p_data -> 'states') = 0
     or jsonb_array_length(p_data -> 'states') > 12
     or exists (select 1 from jsonb_array_elements(p_data -> 'states') s where coalesce(s ->> 'url', '') !~ '^https://') then
    raise exception 'A peça precisa de 1 a 12 estados, cada um com a sua imagem.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.map_pieces (space_id, name, kind, size, data, created_by)
    values (v_space, left(btrim(p_name), 60), p_kind, p_size, p_data, v_user)
    returning id into p_id;
  else
    update public.map_pieces set name = left(btrim(p_name), 60), kind = p_kind, size = p_size, data = p_data, updated_at = now()
    where id = p_id;
  end if;
  return p_id;
end;
$$;

create function public.delete_map_piece(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_space uuid;
begin
  select space_id into v_space from public.map_pieces where id = p_id;
  if v_space is null or not private.can_manage_compendium(v_space, (select auth.uid())) then
    raise exception 'Só quem cuida do compêndio do Cenário apaga peças.' using errcode = '42501';
  end if;
  delete from public.map_pieces where id = p_id;
end;
$$;

revoke execute on function public.save_map_piece(uuid, uuid, text, text, real, jsonb), public.delete_map_piece(uuid) from public, anon;
grant execute on function public.save_map_piece(uuid, uuid, text, text, real, jsonb), public.delete_map_piece(uuid) to authenticated;

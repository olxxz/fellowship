-- Emojis próprios do Cenário: quem gerencia o tema sobe uma imagem com um nome, e `:nome:` no chat (e nas reações)
-- vira a imagem. Até 100 por Cenário. A imagem tem de estar na pasta de emojis do próprio Cenário no armazenamento.

create table public.space_emojis (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces (id) on delete cascade,
  name text not null check (name ~ '^[a-z0-9_]{2,32}$'),
  url text not null check (char_length(url) <= 600),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (space_id, name)
);
alter table public.space_emojis enable row level security;
create policy "emojis: membros veem" on public.space_emojis
  for select to authenticated using (private.is_space_member(space_id, (select auth.uid())));
create policy "emojis: quem gerencia tema apaga" on public.space_emojis
  for delete to authenticated using (private.space_permissions(space_id, (select auth.uid())) & 1024 <> 0);
revoke all on public.space_emojis from anon, authenticated;
grant select, delete on public.space_emojis to authenticated;

-- Põe um emoji (o nome vira minúsculo; só letras sem acento, números e _).
create function public.add_space_emoji(p_space uuid, p_name text, p_url text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_name text := lower(btrim(coalesce(p_name, '')));
  v_id uuid;
begin
  if private.space_permissions(p_space, v_user) & 1024 = 0 then
    raise exception 'Só quem gerencia o tema do Cenário põe emojis.' using errcode = '42501';
  end if;
  if v_name !~ '^[a-z0-9_]{2,32}$' then
    raise exception 'O nome vai de 2 a 32 letras sem acento, números ou _.' using errcode = '22023';
  end if;
  if coalesce(p_url, '') !~ ('^https://[^/]+/storage/v1/object/public/cenarios/' || p_space::text || '/emojis/[^?#]+$') then
    raise exception 'A imagem do emoji tem de ser enviada pelo app.' using errcode = '22023';
  end if;
  if (select count(*) from public.space_emojis where space_id = p_space) >= 100 then
    raise exception 'O Cenário chegou a 100 emojis.' using errcode = '22023';
  end if;
  if exists (select 1 from public.space_emojis where space_id = p_space and name = v_name) then
    raise exception 'Já existe um :%: neste Cenário.', v_name using errcode = '23505';
  end if;
  insert into public.space_emojis (space_id, name, url, created_by) values (p_space, v_name, p_url, v_user) returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.add_space_emoji(uuid, text, text) from public, anon;
grant execute on function public.add_space_emoji(uuid, text, text) to authenticated;

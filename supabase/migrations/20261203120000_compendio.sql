-- Compêndio do Cenário e pacotes.
-- Tudo no Cenário (entradas do compêndio e personagens) tem um número único, como na Pokédex: depois de
-- algumas sessões o grupo lembra "o 12 é o lobo". Pacotes (de uma conta ou oficiais) guardam entradas
-- prontas que se importam para um Cenário (cada uma ganha o próximo número de lá).

alter table public.spaces add column asset_seq integer not null default 0;
alter table public.characters add column number integer;

-- Próximo número do Cenário (sequência única para entradas e personagens).
create function private.next_asset_number(p_space uuid) returns integer
language sql security definer set search_path = '' as $$
  update public.spaces set asset_seq = asset_seq + 1 where id = p_space returning asset_seq;
$$;

-- Personagens já existentes ganham números pela ordem de criação.
do $$
declare
  r record;
begin
  for r in select ch.id, c.space_id from public.characters ch join public.campaigns c on c.id = ch.campaign_id order by ch.created_at loop
    update public.characters set number = private.next_asset_number(r.space_id) where id = r.id;
  end loop;
end;
$$;

create function private.number_character() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.number is null then
    new.number := private.next_asset_number((select space_id from public.campaigns where id = new.campaign_id));
  end if;
  return new;
end;
$$;
create trigger number_character before insert on public.characters for each row execute function private.number_character();

create table public.packs (
  id uuid primary key default gen_random_uuid(),
  -- Dono; nulo = pacote oficial do app (só leitura; dá para duplicar e editar a cópia).
  owner_id uuid references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 600),
  cover_url text check (cover_url is null or char_length(cover_url) <= 1000),
  icon text check (icon is null or icon ~ '^[a-zA-Z]{1,24}$'),
  color text not null default '#d4a24c' check (color ~ '^#[0-9a-f]{6}$'),
  is_public boolean not null default false,
  entry_seq integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.compendium_entries (
  id uuid primary key default gen_random_uuid(),
  space_id uuid references public.spaces (id) on delete cascade,
  pack_id uuid references public.packs (id) on delete cascade,
  number integer not null,
  kind text not null check (kind in ('personagem', 'criatura', 'item', 'arma', 'armadura', 'magia', 'local', 'faccao', 'nota')),
  name text not null check (char_length(name) between 1 and 80),
  summary text not null default '' check (char_length(summary) <= 300),
  body text not null default '' check (char_length(body) <= 20000),
  image_url text check (image_url is null or char_length(image_url) <= 1000),
  -- Créditos da imagem (licença livre, ex.: Openverse).
  image_credit text check (image_credit is null or char_length(image_credit) <= 300),
  icon text check (icon is null or icon ~ '^[a-zA-Z]{1,24}$'),
  color text not null default '#9b9ba5' check (color ~ '^#[0-9a-f]{6}$'),
  -- Atributos e regras: dano, peso, raridade, vida, efeitos…
  data jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 65536),
  tags text[] not null default '{}',
  -- Revelada: os jogadores do Cenário veem. Escondida: só quem gerencia o compêndio (e os mestres).
  revealed boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((space_id is null) <> (pack_id is null)),
  unique (space_id, number),
  unique (pack_id, number)
);
create index compendium_space_idx on public.compendium_entries (space_id, kind);
create index compendium_pack_idx on public.compendium_entries (pack_id);

-- Quem cuida do compêndio do Cenário: quem tem a permissão de compêndio e os mestres das campanhas dele.
create function private.can_manage_compendium(p_space uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.space_permissions(p_space, p_user) & 128) <> 0
    or exists (select 1 from public.campaigns c where c.space_id = p_space and private.campaign_role(c.id, p_user) = 'mestre');
$$;

create function private.can_edit_pack(p_pack uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.packs where id = p_pack and owner_id = p_user);
$$;

alter table public.packs enable row level security;
create policy "pacotes: o dono, os públicos e os oficiais" on public.packs
  for select to authenticated using (owner_id = (select auth.uid()) or is_public or owner_id is null);

alter table public.compendium_entries enable row level security;
create policy "compêndio: reveladas para o Cenário; tudo para quem cuida; pacotes visíveis" on public.compendium_entries
  for select to authenticated using (
    (space_id is not null and (
      (revealed and private.is_space_member(space_id, (select auth.uid())))
      or private.can_manage_compendium(space_id, (select auth.uid()))
    ))
    or (pack_id is not null and exists (
      select 1 from public.packs p where p.id = pack_id and (p.owner_id = (select auth.uid()) or p.is_public or p.owner_id is null)
    ))
  );

revoke all on public.packs, public.compendium_entries from anon, authenticated;
grant select on public.packs, public.compendium_entries to authenticated;

-- Criar ou editar uma entrada (num Cenário ou num pacote). Devolve o id.
create function public.save_compendium_entry(
  p_id uuid, p_space uuid, p_pack uuid, p_kind text, p_name text, p_summary text, p_body text,
  p_image text, p_image_credit text, p_icon text, p_color text, p_data jsonb, p_tags text[], p_revealed boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_entry public.compendium_entries;
  v_space uuid := p_space;
  v_pack uuid := p_pack;
  v_number integer;
begin
  if p_id is not null then
    select * into v_entry from public.compendium_entries where id = p_id;
    if v_entry.id is null then
      raise exception 'Entrada não encontrada.' using errcode = '22023';
    end if;
    v_space := v_entry.space_id;
    v_pack := v_entry.pack_id;
  end if;
  if (v_space is null) = (v_pack is null) then
    raise exception 'Escolha um Cenário ou um pacote.' using errcode = '22023';
  end if;
  if v_space is not null and not private.can_manage_compendium(v_space, v_user) then
    raise exception 'Você não cuida do compêndio deste Cenário.' using errcode = '42501';
  end if;
  if v_pack is not null and not private.can_edit_pack(v_pack, v_user) then
    raise exception 'Só o dono edita este pacote.' using errcode = '42501';
  end if;
  if p_id is null then
    if v_space is not null then
      v_number := private.next_asset_number(v_space);
    else
      update public.packs set entry_seq = greatest(entry_seq, coalesce((select max(number) from public.compendium_entries where pack_id = v_pack), 0)) + 1
      where id = v_pack returning entry_seq into v_number;
    end if;
    insert into public.compendium_entries (space_id, pack_id, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, revealed, created_by)
    values (v_space, v_pack, v_number, p_kind, left(btrim(p_name), 80), left(coalesce(p_summary, ''), 300), left(coalesce(p_body, ''), 20000),
            private.clean_url(p_image), left(nullif(btrim(coalesce(p_image_credit, '')), ''), 300), private.clean_icon(p_icon),
            private.clean_color(p_color, '#9b9ba5'), coalesce(p_data, '{}'::jsonb), coalesce(p_tags, '{}'), coalesce(p_revealed, false), v_user)
    returning id into p_id;
  else
    update public.compendium_entries set
      kind = p_kind, name = left(btrim(p_name), 80), summary = left(coalesce(p_summary, ''), 300), body = left(coalesce(p_body, ''), 20000),
      image_url = private.clean_url(p_image), image_credit = left(nullif(btrim(coalesce(p_image_credit, '')), ''), 300), icon = private.clean_icon(p_icon),
      color = private.clean_color(p_color, color), data = coalesce(p_data, '{}'::jsonb), tags = coalesce(p_tags, '{}'),
      revealed = coalesce(p_revealed, revealed), updated_at = now()
    where id = p_id;
  end if;
  return p_id;
end;
$$;

create function public.delete_compendium_entry(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_entry public.compendium_entries;
begin
  select * into v_entry from public.compendium_entries where id = p_id;
  if v_entry.id is null then
    return;
  end if;
  if (v_entry.space_id is not null and not private.can_manage_compendium(v_entry.space_id, (select auth.uid())))
     or (v_entry.pack_id is not null and not private.can_edit_pack(v_entry.pack_id, (select auth.uid()))) then
    raise exception 'Você não pode apagar esta entrada.' using errcode = '42501';
  end if;
  delete from public.compendium_entries where id = p_id;
end;
$$;

create function public.reveal_compendium_entry(p_id uuid, p_revealed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_space uuid := (select space_id from public.compendium_entries where id = p_id);
begin
  if v_space is null or not private.can_manage_compendium(v_space, (select auth.uid())) then
    raise exception 'Você não cuida do compêndio deste Cenário.' using errcode = '42501';
  end if;
  update public.compendium_entries set revealed = coalesce(p_revealed, false), updated_at = now() where id = p_id;
end;
$$;

-- Pacotes ------------------------------------------------------------------------------------------------------

create function public.save_pack(p_id uuid, p_name text, p_description text, p_cover text, p_icon text, p_color text, p_public boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.packs (owner_id, name, description, cover_url, icon, color, is_public)
    values (v_user, left(btrim(p_name), 80), left(coalesce(p_description, ''), 600), private.clean_url(p_cover), private.clean_icon(p_icon), private.clean_color(p_color, '#d4a24c'), coalesce(p_public, false))
    returning id into p_id;
  else
    if not private.can_edit_pack(p_id, v_user) then
      raise exception 'Só o dono edita este pacote.' using errcode = '42501';
    end if;
    update public.packs set name = left(btrim(p_name), 80), description = left(coalesce(p_description, ''), 600), cover_url = private.clean_url(p_cover),
      icon = private.clean_icon(p_icon), color = private.clean_color(p_color, color), is_public = coalesce(p_public, is_public), updated_at = now()
    where id = p_id;
  end if;
  return p_id;
end;
$$;

create function public.delete_pack(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.can_edit_pack(p_id, (select auth.uid())) then
    raise exception 'Só o dono apaga este pacote.' using errcode = '42501';
  end if;
  delete from public.packs where id = p_id;
end;
$$;

-- Duplicar um pacote (oficial, público ou seu) para a sua conta, para editar a cópia.
create function public.duplicate_pack(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_src public.packs;
  v_new uuid;
begin
  select * into v_src from public.packs where id = p_id and (owner_id = v_user or is_public or owner_id is null);
  if v_src.id is null then
    raise exception 'Pacote não encontrado.' using errcode = '22023';
  end if;
  insert into public.packs (owner_id, name, description, cover_url, icon, color, is_public, entry_seq)
  values (v_user, left(v_src.name || case when v_src.owner_id = v_user then ' (cópia)' else '' end, 80), v_src.description, v_src.cover_url, v_src.icon, v_src.color, false, v_src.entry_seq)
  returning id into v_new;
  insert into public.compendium_entries (pack_id, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, revealed, created_by)
  select v_new, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, true, v_user from public.compendium_entries where pack_id = p_id;
  return v_new;
end;
$$;

-- Importar entradas de um pacote para o compêndio de um Cenário (todas, ou só as escolhidas). Chegam escondidas.
create function public.import_pack(p_pack uuid, p_space uuid, p_entries uuid[] default null) returns integer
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
    insert into public.compendium_entries (space_id, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, revealed, created_by)
    values (p_space, private.next_asset_number(p_space), r.kind, r.name, r.summary, r.body, r.image_url, r.image_credit, r.icon, r.color, r.data, r.tags, false, v_user);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.compendium_entries;
  end if;
end;
$$;

revoke execute on function
  public.save_compendium_entry(uuid, uuid, uuid, text, text, text, text, text, text, text, text, jsonb, text[], boolean),
  public.delete_compendium_entry(uuid), public.reveal_compendium_entry(uuid, boolean),
  public.save_pack(uuid, text, text, text, text, text, boolean), public.delete_pack(uuid), public.duplicate_pack(uuid),
  public.import_pack(uuid, uuid, uuid[])
from public, anon;
grant execute on function
  public.save_compendium_entry(uuid, uuid, uuid, text, text, text, text, text, text, text, text, jsonb, text[], boolean),
  public.delete_compendium_entry(uuid), public.reveal_compendium_entry(uuid, boolean),
  public.save_pack(uuid, text, text, text, text, text, boolean), public.delete_pack(uuid), public.duplicate_pack(uuid),
  public.import_pack(uuid, uuid, uuid[])
to authenticated;

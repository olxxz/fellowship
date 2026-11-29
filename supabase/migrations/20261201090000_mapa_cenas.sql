-- Mapa da Mesa, fase 1: cenas salvas (cada uma com imagem, grade e fichas), preparar sem os jogadores verem,
-- fichas avulsas com imagem/tamanho, objetos (assets), fichas escondidas, notas e vida só do mestre e uma
-- biblioteca de fichas da campanha. Substitui o mapa único por campanha da migração anterior.

create table public.map_scenes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  url text check (url is null or char_length(url) <= 1000),
  -- Lado do quadrado em fração da largura da imagem; null = sem grade.
  grid_cell real check (grid_cell is null or grid_cell between 0.004 and 0.5),
  -- Deslocamento da grade, em fração do quadrado (0 a 1).
  grid_x real not null default 0 check (grid_x between 0 and 1),
  grid_y real not null default 0 check (grid_y between 0 and 1),
  grid_show boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index map_scenes_campaign_idx on public.map_scenes (campaign_id, position);

-- Cena que os jogadores veem (null = sem mapa no palco).
alter table public.campaigns add column map_scene_id uuid references public.map_scenes (id) on delete set null;

alter table public.map_tokens
  add column scene_id uuid references public.map_scenes (id) on delete cascade,
  -- ficha (personagem, inimigo, marcador) ou objeto (imagem sem borda, abaixo das fichas, só o mestre mexe).
  add column kind text not null default 'ficha' check (kind in ('ficha', 'objeto')),
  add column image_url text check (image_url is null or char_length(image_url) <= 1000),
  -- Em quadrados (1 = 1×1).
  add column size real not null default 1 check (size between 0.25 and 12),
  add column hidden boolean not null default false;

-- O mapa único de cada campanha vira a primeira cena.
insert into public.map_scenes (campaign_id, name, url, grid_cell)
select c.id, 'Mapa', c.map_url, case when c.map_grid is null then null else 1.0 / c.map_grid end
from public.campaigns c
where c.map_url is not null or exists (select 1 from public.map_tokens t where t.campaign_id = c.id);
update public.map_tokens t set scene_id = s.id from public.map_scenes s where s.campaign_id = t.campaign_id;
update public.campaigns c set map_scene_id = s.id from public.map_scenes s where s.campaign_id = c.id and c.map_on and c.map_url is not null;
alter table public.map_tokens alter column scene_id set not null;
create index map_tokens_scene_idx on public.map_tokens (scene_id);

drop function public.set_campaign_map(uuid, text, integer, boolean);
drop function public.add_character_tokens(uuid);
drop function public.add_map_token(uuid, text, text);
alter table public.campaigns drop column map_url, drop column map_grid, drop column map_on;

-- Notas e vida: só o mestre vê (o inimigo inesperado, o PV que sobrou).
create table public.map_token_notes (
  token_id uuid primary key references public.map_tokens (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  notes text not null default '' check (char_length(notes) <= 2000),
  hp integer check (hp between -9999 and 99999),
  hp_max integer check (hp_max between 0 and 99999),
  updated_at timestamptz not null default now()
);

-- Biblioteca de fichas da campanha (só o mestre).
create table public.token_presets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  kind text not null default 'ficha' check (kind in ('ficha', 'objeto')),
  color text not null default '#9b9ba5' check (color ~ '^#[0-9a-f]{6}$'),
  image_url text check (image_url is null or char_length(image_url) <= 1000),
  size real not null default 1 check (size between 0.25 and 12),
  notes text not null default '' check (char_length(notes) <= 2000),
  hp_max integer check (hp_max between 0 and 99999),
  created_at timestamptz not null default now()
);
create index token_presets_campaign_idx on public.token_presets (campaign_id);

-- Leitura: o mestre vê tudo; quem joga vê só a cena mostrada e as fichas não escondidas dela.
alter table public.map_scenes enable row level security;
create policy "cenas do mapa: mestre todas, jogadores a mostrada" on public.map_scenes
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (private.campaign_role(campaign_id, (select auth.uid())) is not null
        and id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );

drop policy "fichas do mapa: quem joga vê" on public.map_tokens;
create policy "fichas do mapa: mestre todas, jogadores as visíveis da cena mostrada" on public.map_tokens
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (not hidden and private.campaign_role(campaign_id, (select auth.uid())) is not null
        and scene_id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );

alter table public.map_token_notes enable row level security;
create policy "notas das fichas: só o mestre" on public.map_token_notes
  for select to authenticated using (private.is_campaign_master(campaign_id, (select auth.uid())));

alter table public.token_presets enable row level security;
create policy "biblioteca de fichas: só o mestre" on public.token_presets
  for select to authenticated using (private.is_campaign_master(campaign_id, (select auth.uid())));

revoke all on public.map_scenes, public.map_token_notes, public.token_presets from anon, authenticated;
grant select on public.map_scenes, public.map_token_notes, public.token_presets to authenticated;

create function private.require_master(p_campaign uuid, p_msg text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_campaign is null or not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception '%', p_msg using errcode = '42501';
  end if;
end;
$$;

create function private.clean_url(p_url text) returns text
language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(p_url, '')) ~ '^https?://' then left(btrim(p_url), 1000) else null end;
$$;

create function private.clean_color(p_color text, p_default text) returns text
language sql immutable set search_path = '' as $$
  select case when lower(coalesce(p_color, '')) ~ '^#[0-9a-f]{6}$' then lower(p_color) else p_default end;
$$;

-- Cenas -------------------------------------------------------------------------------------------------------

create function public.create_map_scene(p_campaign uuid, p_name text, p_url text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master(p_campaign, 'Só o mestre cria cenas.');
  insert into public.map_scenes (campaign_id, name, url, position)
  values (p_campaign, coalesce(nullif(left(btrim(coalesce(p_name, '')), 60), ''), 'Nova cena'), private.clean_url(p_url),
          coalesce((select max(position) + 1 from public.map_scenes where campaign_id = p_campaign), 0))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_map_scene(p_scene uuid, p_name text, p_url text, p_grid_cell real, p_grid_x real, p_grid_y real, p_grid_show boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre edita cenas.');
  if p_grid_cell is not null and p_grid_cell not between 0.004 and 0.5 then
    raise exception 'Tamanho de grade inválido.' using errcode = '22023';
  end if;
  update public.map_scenes set
    name = coalesce(nullif(left(btrim(coalesce(p_name, '')), 60), ''), name),
    url = private.clean_url(p_url),
    grid_cell = p_grid_cell,
    grid_x = least(1, greatest(0, coalesce(p_grid_x, 0))),
    grid_y = least(1, greatest(0, coalesce(p_grid_y, 0))),
    grid_show = coalesce(p_grid_show, grid_show),
    updated_at = now()
  where id = p_scene;
end;
$$;

create function public.delete_map_scene(p_scene uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre apaga cenas.');
  delete from public.map_scenes where id = p_scene;
end;
$$;

-- Mostrar uma cena para todos (null = tirar o mapa do palco).
create function public.show_map_scene(p_campaign uuid, p_scene uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master(p_campaign, 'Só o mestre troca a cena.');
  if p_scene is not null and not exists (select 1 from public.map_scenes where id = p_scene and campaign_id = p_campaign) then
    raise exception 'Cena não encontrada.' using errcode = '22023';
  end if;
  update public.campaigns set map_scene_id = p_scene where id = p_campaign;
end;
$$;

-- Fichas ------------------------------------------------------------------------------------------------------

-- Uma ficha para cada personagem que ainda não está na cena (jogadores e NPCs revelados), em volta de (x, y).
create function public.add_character_tokens(p_scene uuid, p_x real default 0.5, p_y real default 0.5) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_count integer;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe fichas no mapa.');
  with novos as (
    select c.id, c.name, c.color, row_number() over (order by c.kind desc, c.created_at) - 1 as n
    from public.characters c
    where c.campaign_id = v_campaign and (c.kind = 'pc' or c.revealed)
      and not exists (select 1 from public.map_tokens t where t.character_id = c.id and t.scene_id = p_scene)
  )
  insert into public.map_tokens (campaign_id, scene_id, character_id, label, color, x, y)
  select v_campaign, p_scene, id, left(name, 40), color,
    least(1, greatest(0, coalesce(p_x, 0.5) + ((n % 4) - 1.5) * 0.04)),
    least(1, greatest(0, coalesce(p_y, 0.5) + ((n / 4) * 0.06)))
  from novos;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create function public.add_map_token(p_scene uuid, p_label text, p_color text, p_image text, p_kind text, p_size real, p_x real, p_y real, p_hidden boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_id uuid;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe fichas no mapa.');
  insert into public.map_tokens (campaign_id, scene_id, label, color, image_url, kind, size, x, y, hidden)
  values (v_campaign, p_scene, coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), 'Ficha'), private.clean_color(p_color, '#9b9ba5'),
          private.clean_url(p_image), case when p_kind = 'objeto' then 'objeto' else 'ficha' end,
          least(12, greatest(0.25, coalesce(p_size, 1))), least(1, greatest(0, coalesce(p_x, 0.5))), least(1, greatest(0, coalesce(p_y, 0.5))),
          coalesce(p_hidden, false))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_map_token(p_token uuid, p_label text, p_color text, p_image text, p_size real, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre edita fichas do mapa.');
  update public.map_tokens set
    label = coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), label),
    color = private.clean_color(p_color, color),
    image_url = private.clean_url(p_image),
    size = least(12, greatest(0.25, coalesce(p_size, size))),
    hidden = coalesce(p_hidden, hidden),
    updated_at = now()
  where id = p_token;
end;
$$;

create function public.set_token_notes(p_token uuid, p_notes text, p_hp integer, p_hp_max integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_tokens where id = p_token);
begin
  perform private.require_master(v_campaign, 'Só o mestre anota nas fichas.');
  insert into public.map_token_notes (token_id, campaign_id, notes, hp, hp_max)
  values (p_token, v_campaign, left(coalesce(p_notes, ''), 2000), p_hp, p_hp_max)
  on conflict (token_id) do update set notes = excluded.notes, hp = excluded.hp, hp_max = excluded.hp_max, updated_at = now();
end;
$$;

-- Mover: o mestre move qualquer ficha; o jogador, as dos personagens dele na cena mostrada.
create or replace function public.move_map_token(p_token uuid, p_x real, p_y real) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_owner uuid;
  v_scene uuid;
  v_hidden boolean;
begin
  select t.campaign_id, c.owner_id, t.scene_id, t.hidden into v_campaign, v_owner, v_scene, v_hidden
  from public.map_tokens t left join public.characters c on c.id = t.character_id
  where t.id = p_token;
  if v_campaign is null then
    raise exception 'Ficha não encontrada.' using errcode = '22023';
  end if;
  if not private.is_campaign_master(v_campaign, v_user) and (
    v_owner is null or v_owner <> v_user or v_hidden
    or v_scene is distinct from (select map_scene_id from public.campaigns where id = v_campaign)
  ) then
    raise exception 'Você só move as fichas dos seus personagens.' using errcode = '42501';
  end if;
  update public.map_tokens set x = least(1, greatest(0, p_x)), y = least(1, greatest(0, p_y)), updated_at = now() where id = p_token;
end;
$$;

-- Biblioteca --------------------------------------------------------------------------------------------------

create function public.save_token_preset(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre salva fichas na biblioteca.');
  insert into public.token_presets (campaign_id, label, kind, color, image_url, size, notes, hp_max)
  select t.campaign_id, t.label, t.kind, t.color, t.image_url, t.size, coalesce(n.notes, ''), n.hp_max
  from public.map_tokens t left join public.map_token_notes n on n.token_id = t.id
  where t.id = p_token
  returning id into v_id;
  return v_id;
end;
$$;

create function public.delete_token_preset(p_preset uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.token_presets where id = p_preset), 'Só o mestre mexe na biblioteca.');
  delete from public.token_presets where id = p_preset;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.map_scenes, public.map_token_notes;
  end if;
end;
$$;

revoke execute on function private.require_master(uuid, text) from public, anon, authenticated;
revoke execute on function
  public.create_map_scene(uuid, text, text), public.update_map_scene(uuid, text, text, real, real, real, boolean),
  public.delete_map_scene(uuid), public.show_map_scene(uuid, uuid), public.add_character_tokens(uuid, real, real),
  public.add_map_token(uuid, text, text, text, text, real, real, real, boolean), public.update_map_token(uuid, text, text, text, real, boolean),
  public.set_token_notes(uuid, text, integer, integer), public.save_token_preset(uuid), public.delete_token_preset(uuid)
from public, anon;
grant execute on function
  public.create_map_scene(uuid, text, text), public.update_map_scene(uuid, text, text, real, real, real, boolean),
  public.delete_map_scene(uuid), public.show_map_scene(uuid, uuid), public.add_character_tokens(uuid, real, real),
  public.add_map_token(uuid, text, text, text, text, real, real, real, boolean), public.update_map_token(uuid, text, text, text, real, boolean),
  public.set_token_notes(uuid, text, integer, integer), public.save_token_preset(uuid), public.delete_token_preset(uuid)
to authenticated;

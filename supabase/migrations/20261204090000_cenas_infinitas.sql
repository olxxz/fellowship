-- Cenas sem limite de tamanho. As posições passam a ser em quadrados (1 = um quadrado da grade), sem limite, e
-- as imagens de mapa viram peças (map_tokens com kind 'mapa'): várias por cena, cada uma com posição (canto
-- superior esquerdo) e largura em quadrados (altura automática pela proporção da imagem, ou fixa).
-- Cenas antigas: as sem imagem são convertidas aqui; as com imagem guardam legacy_cols e o app do mestre
-- termina a conversão quando abrir a cena (precisa da proporção da imagem, que o banco não conhece).

alter table public.map_tokens drop constraint if exists map_tokens_x_check;
alter table public.map_tokens drop constraint if exists map_tokens_y_check;
alter table public.map_tokens add constraint map_tokens_x_check check (x between -100000 and 100000);
alter table public.map_tokens add constraint map_tokens_y_check check (y between -100000 and 100000);
alter table public.map_tokens drop constraint if exists map_tokens_kind_check;
alter table public.map_tokens add constraint map_tokens_kind_check check (kind in ('ficha', 'objeto', 'mapa'));
alter table public.map_tokens
  add column w real check (w is null or w between 0.25 and 2000),
  add column h real check (h is null or h between 0.25 and 2000);

-- Largura da cena antiga em quadrados (para converter as posições 0–1). Null = já convertida.
alter table public.map_scenes add column legacy_cols real;

-- Sem imagem: a cena antiga tinha 1600×1000 px; vira largura = colunas e altura = colunas × 0,625.
update public.map_tokens t set
  x = t.x * (case when s.grid_cell is null then 24 else 1 / s.grid_cell end),
  y = t.y * (case when s.grid_cell is null then 24 else 1 / s.grid_cell end) * 0.625,
  size = case when s.grid_cell is null then t.size else t.size end
from public.map_scenes s
where s.id = t.scene_id and s.url is null;

-- Com imagem: a imagem vira uma peça no canto (0, 0) e a cena fica marcada para o app converter as fichas.
insert into public.map_tokens (campaign_id, scene_id, label, kind, image_url, x, y, w, size, color)
select s.campaign_id, s.id, 'Mapa', 'mapa', s.url, 0, 0, case when s.grid_cell is null then 24 else 1 / s.grid_cell end, 1, '#9b9ba5'
from public.map_scenes s where s.url is not null;
update public.map_scenes set legacy_cols = case when grid_cell is null then 24 else 1 / grid_cell end where url is not null;
-- Grade agora é liga/desliga (o tamanho é sempre 1 quadrado); o alinhamento fica em cada imagem.
update public.map_scenes set grid_cell = 1 where grid_cell is not null;
alter table public.map_scenes drop constraint if exists map_scenes_grid_cell_check;
alter table public.map_scenes add constraint map_scenes_grid_cell_check check (grid_cell is null or grid_cell > 0);

-- O app do mestre termina a conversão de uma cena antiga com imagem (com a proporção altura/largura dela).
create function public.convert_legacy_scene(p_scene uuid, p_aspect real) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_scene public.map_scenes;
begin
  select * into v_scene from public.map_scenes where id = p_scene;
  perform private.require_master(v_scene.campaign_id, 'Só o mestre converte a cena.');
  if v_scene.legacy_cols is null or p_aspect is null or p_aspect <= 0 then
    return;
  end if;
  update public.map_tokens set x = x * v_scene.legacy_cols, y = y * v_scene.legacy_cols * p_aspect
  where scene_id = p_scene and kind <> 'mapa';
  update public.map_scenes set legacy_cols = null, url = null where id = p_scene;
end;
$$;

-- Mover sem limite (antes ia de 0 a 1).
create or replace function public.move_map_token(p_token uuid, p_x real, p_y real) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_owner uuid;
  v_scene uuid;
  v_hidden boolean;
  v_kind text;
begin
  select t.campaign_id, c.owner_id, t.scene_id, t.hidden, t.kind into v_campaign, v_owner, v_scene, v_hidden, v_kind
  from public.map_tokens t left join public.characters c on c.id = t.character_id
  where t.id = p_token;
  if v_campaign is null then
    raise exception 'Ficha não encontrada.' using errcode = '22023';
  end if;
  if not private.is_campaign_master(v_campaign, v_user) and (
    v_kind <> 'ficha' or v_owner is null or v_owner <> v_user or v_hidden
    or v_scene is distinct from (select map_scene_id from public.campaigns where id = v_campaign)
  ) then
    raise exception 'Você só move as fichas dos seus personagens.' using errcode = '42501';
  end if;
  update public.map_tokens set x = least(100000, greatest(-100000, p_x)), y = least(100000, greatest(-100000, p_y)), updated_at = now() where id = p_token;
end;
$$;

drop function public.add_map_token(uuid, text, text, text, text, real, real, real, boolean, text);
create function public.add_map_token(p_scene uuid, p_label text, p_color text, p_image text, p_kind text, p_size real, p_x real, p_y real, p_hidden boolean, p_icon text default null, p_w real default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_id uuid;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe fichas no mapa.');
  insert into public.map_tokens (campaign_id, scene_id, label, color, image_url, kind, size, x, y, hidden, icon, w)
  values (v_campaign, p_scene, coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), 'Ficha'), private.clean_color(p_color, '#9b9ba5'),
          private.clean_url(p_image), case when p_kind in ('objeto', 'mapa') then p_kind else 'ficha' end,
          least(12, greatest(0.25, coalesce(p_size, 1))), least(100000, greatest(-100000, coalesce(p_x, 0))), least(100000, greatest(-100000, coalesce(p_y, 0))),
          coalesce(p_hidden, false), private.clean_icon(p_icon), case when p_kind = 'mapa' then least(2000, greatest(0.25, coalesce(p_w, 20))) else null end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Imagem de mapa: posição (canto superior esquerdo) e tamanho em quadrados (h null = pela proporção da imagem).
create function public.set_map_tile(p_token uuid, p_x real, p_y real, p_w real, p_h real) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token and kind = 'mapa'), 'Só o mestre mexe nas imagens do mapa.');
  update public.map_tokens set x = least(100000, greatest(-100000, p_x)), y = least(100000, greatest(-100000, p_y)),
    w = least(2000, greatest(0.25, coalesce(p_w, w, 20))), h = case when p_h is null then null else least(2000, greatest(0.25, p_h)) end, updated_at = now()
  where id = p_token;
end;
$$;

-- Personagens postos em volta de (x, y), agora em quadrados.
create or replace function public.add_character_tokens(p_scene uuid, p_x real default 0, p_y real default 0) returns integer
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
  select v_campaign, p_scene, id, left(name, 40), color, coalesce(p_x, 0) + ((n % 4) - 1.5), coalesce(p_y, 0) + (n / 4)
  from novos;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Nova cena com imagem: a imagem já entra como peça (20 quadrados de largura; ajuste depois).
create or replace function public.create_map_scene(p_campaign uuid, p_name text, p_url text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master(p_campaign, 'Só o mestre cria cenas.');
  insert into public.map_scenes (campaign_id, name, grid_cell, position)
  values (p_campaign, coalesce(nullif(left(btrim(coalesce(p_name, '')), 60), ''), 'Nova cena'), 1,
          coalesce((select max(position) + 1 from public.map_scenes where campaign_id = p_campaign), 0))
  returning id into v_id;
  if private.clean_url(p_url) is not null then
    insert into public.map_tokens (campaign_id, scene_id, label, kind, image_url, x, y, w, color)
    values (p_campaign, v_id, 'Mapa', 'mapa', private.clean_url(p_url), 0, 0, 20, '#9b9ba5');
  end if;
  return v_id;
end;
$$;

revoke execute on function public.convert_legacy_scene(uuid, real), public.set_map_tile(uuid, real, real, real, real),
  public.add_map_token(uuid, text, text, text, text, real, real, real, boolean, text, real) from public, anon;
grant execute on function public.convert_legacy_scene(uuid, real), public.set_map_tile(uuid, real, real, real, real),
  public.add_map_token(uuid, text, text, text, text, real, real, real, boolean, text, real) to authenticated;

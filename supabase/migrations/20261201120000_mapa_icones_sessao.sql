-- Mapa: ícone para fichas e objetos sem imagem, girar objetos e chão desenhado para cenas sem imagem. Sessão: reabrir a última (encerrada sem querer, queda de luz…).

alter table public.map_tokens add column icon text check (icon is null or icon ~ '^[a-zA-Z]{1,24}$');
alter table public.token_presets add column icon text check (icon is null or icon ~ '^[a-zA-Z]{1,24}$');
alter table public.map_tokens add column rotation smallint not null default 0 check (rotation between 0 and 359);
-- Chão desenhado (para improvisar uma estrada, uma sala, uma clareira sem subir imagem).
alter table public.map_scenes add column floor text check (floor in ('grama', 'terra', 'pedra', 'madeira', 'lajota', 'areia', 'neve', 'agua', 'masmorra'));

create function public.rotate_map_token(p_token uuid, p_rotation integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre gira objetos.');
  update public.map_tokens set rotation = ((coalesce(p_rotation, 0) % 360) + 360) % 360, updated_at = now() where id = p_token;
end;
$$;

create function public.set_scene_floor(p_scene uuid, p_floor text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre edita cenas.');
  update public.map_scenes set floor = case when p_floor in ('grama', 'terra', 'pedra', 'madeira', 'lajota', 'areia', 'neve', 'agua', 'masmorra') then p_floor else null end, updated_at = now()
  where id = p_scene;
end;
$$;

create function private.clean_icon(p_icon text) returns text
language sql immutable set search_path = '' as $$
  select case when coalesce(p_icon, '') ~ '^[a-zA-Z]{1,24}$' then p_icon else null end;
$$;

drop function public.add_map_token(uuid, text, text, text, text, real, real, real, boolean);
drop function public.update_map_token(uuid, text, text, text, real, boolean);

create function public.add_map_token(p_scene uuid, p_label text, p_color text, p_image text, p_kind text, p_size real, p_x real, p_y real, p_hidden boolean, p_icon text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_id uuid;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe fichas no mapa.');
  insert into public.map_tokens (campaign_id, scene_id, label, color, image_url, kind, size, x, y, hidden, icon)
  values (v_campaign, p_scene, coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), 'Ficha'), private.clean_color(p_color, '#9b9ba5'),
          private.clean_url(p_image), case when p_kind = 'objeto' then 'objeto' else 'ficha' end,
          least(12, greatest(0.25, coalesce(p_size, 1))), least(1, greatest(0, coalesce(p_x, 0.5))), least(1, greatest(0, coalesce(p_y, 0.5))),
          coalesce(p_hidden, false), private.clean_icon(p_icon))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_map_token(p_token uuid, p_label text, p_color text, p_image text, p_size real, p_hidden boolean, p_icon text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre edita fichas do mapa.');
  update public.map_tokens set
    label = coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), label),
    color = private.clean_color(p_color, color),
    image_url = private.clean_url(p_image),
    size = least(12, greatest(0.25, coalesce(p_size, size))),
    hidden = coalesce(p_hidden, hidden),
    icon = private.clean_icon(p_icon),
    updated_at = now()
  where id = p_token;
end;
$$;

create or replace function public.save_token_preset(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre salva fichas na biblioteca.');
  insert into public.token_presets (campaign_id, label, kind, color, image_url, size, notes, hp_max, icon)
  select t.campaign_id, t.label, t.kind, t.color, t.image_url, t.size, coalesce(n.notes, ''), n.hp_max, t.icon
  from public.map_tokens t left join public.map_token_notes n on n.token_id = t.id
  where t.id = p_token
  returning id into v_id;
  return v_id;
end;
$$;

-- Reabrir a última sessão encerrada (só se não houver outra aberta). Devolve o número dela.
create function public.reopen_session(p_campaign uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_number integer;
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre reabre a sessão.' using errcode = '42501';
  end if;
  if exists (select 1 from public.campaign_sessions where campaign_id = p_campaign and ended_at is null) then
    raise exception 'Já existe uma sessão aberta.' using errcode = '22023';
  end if;
  select id, number into v_id, v_number from public.campaign_sessions where campaign_id = p_campaign order by number desc limit 1;
  if v_id is null then
    raise exception 'Nenhuma sessão para reabrir.' using errcode = '22023';
  end if;
  update public.campaign_sessions set ended_at = null where id = v_id;
  return v_number;
end;
$$;

revoke execute on function public.add_map_token(uuid, text, text, text, text, real, real, real, boolean, text),
  public.update_map_token(uuid, text, text, text, real, boolean, text), public.reopen_session(uuid),
  public.rotate_map_token(uuid, integer), public.set_scene_floor(uuid, text) from public, anon;
grant execute on function public.add_map_token(uuid, text, text, text, text, real, real, real, boolean, text),
  public.update_map_token(uuid, text, text, text, real, boolean, text), public.reopen_session(uuid),
  public.rotate_map_token(uuid, integer), public.set_scene_floor(uuid, text) to authenticated;

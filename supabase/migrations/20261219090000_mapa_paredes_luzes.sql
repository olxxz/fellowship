-- Mapa, fase 3: paredes, portas e luzes de cada cena. Chegam pela importação de mapas Universal VTT (.dd2vtt do
-- Dungeondraft, Dungeon Alchemist, .uvtt, .df2vtt) e, depois, pelo construtor de cenas. Ficam guardadas para a
-- visão dinâmica; por enquanto o mestre as vê no mapa e abre e fecha as portas.
-- Posições em quadrados, como o resto do mapa (1 = um quadrado da grade).

create table public.map_walls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  scene_id uuid not null references public.map_scenes (id) on delete cascade,
  -- parede: bloqueia a visão. objeto: também bloqueia, mas é um objeto do mapa (estante, pilar). porta: abre e fecha.
  kind text not null check (kind in ('parede', 'objeto', 'porta')),
  -- [[x, y], …]; a porta tem as duas pontas.
  points jsonb not null,
  aberta boolean not null default false,
  created_at timestamptz not null default now(),
  check (kind = 'porta' or not aberta)
);
create index map_walls_scene_idx on public.map_walls (scene_id);

create table public.map_lights (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  scene_id uuid not null references public.map_scenes (id) on delete cascade,
  x real not null check (x between -100000 and 100000),
  y real not null check (y between -100000 and 100000),
  -- Alcance em quadrados.
  raio real not null check (raio > 0 and raio <= 500),
  cor text not null default '#ffffff' check (cor ~ '^#[0-9a-f]{6}$'),
  intensidade real not null default 1 check (intensidade between 0 and 10),
  created_at timestamptz not null default now()
);
create index map_lights_scene_idx on public.map_lights (scene_id);

-- Leitura: o mestre vê as de todas as cenas; quem está na campanha, só as da cena mostrada (a visão dinâmica do
-- jogador vai precisar delas no navegador).
alter table public.map_walls enable row level security;
create policy "paredes do mapa: mestre todas, campanha as da cena mostrada" on public.map_walls
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (private.campaign_role(campaign_id, (select auth.uid())) is not null
        and scene_id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );
alter table public.map_lights enable row level security;
create policy "luzes do mapa: mestre todas, campanha as da cena mostrada" on public.map_lights
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (private.campaign_role(campaign_id, (select auth.uid())) is not null
        and scene_id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );
revoke all on public.map_walls, public.map_lights from anon, authenticated;
grant select on public.map_walls, public.map_lights to authenticated;

-- Importar um mapa: cena nova com a imagem do tamanho do mapa (em quadrados), as paredes, as portas e as luzes.
-- p_walls: [{ "kind": "parede" | "objeto" | "porta", "points": [[x, y], …], "aberta": bool }]
-- p_lights: [{ "x": n, "y": n, "raio": n, "cor": "#rrggbb", "intensidade": n }]
create function public.import_map_scene(p_campaign uuid, p_name text, p_url text, p_cols real, p_rows real, p_walls jsonb, p_lights jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_walls jsonb := coalesce(p_walls, '[]'::jsonb);
  v_lights jsonb := coalesce(p_lights, '[]'::jsonb);
  v_id uuid;
begin
  perform private.require_master(p_campaign, 'Só o mestre importa mapas.');
  if p_cols is null or p_rows is null or p_cols <= 0 or p_rows <= 0 or p_cols > 2000 or p_rows > 2000 then
    raise exception 'Tamanho do mapa inválido.' using errcode = '22023';
  end if;
  if jsonb_typeof(v_walls) <> 'array' or jsonb_typeof(v_lights) <> 'array' then
    raise exception 'Paredes e luzes precisam ser listas.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_walls) > 5000 then
    raise exception 'O mapa tem paredes demais (até 5000).' using errcode = '22023';
  end if;
  if jsonb_array_length(v_lights) > 500 then
    raise exception 'O mapa tem luzes demais (até 500).' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_walls) w
    -- CASE: o Postgres não garante a ordem do OR, e contar pontos de algo que não é lista dá erro.
    where case
      when jsonb_typeof(w) <> 'object' or coalesce(w ->> 'kind', '') not in ('parede', 'objeto', 'porta') then true
      when jsonb_typeof(w -> 'points') is distinct from 'array' then true
      when w ->> 'kind' = 'porta' then jsonb_array_length(w -> 'points') <> 2
      else jsonb_array_length(w -> 'points') < 2
    end
  ) then
    raise exception 'Parede inválida no mapa.' using errcode = '22023';
  end if;
  if (select coalesce(sum(jsonb_array_length(w -> 'points')), 0) from jsonb_array_elements(v_walls) w) > 60000 then
    raise exception 'O mapa tem pontos de parede demais.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(v_lights) l
    where case
      when jsonb_typeof(l) <> 'object' then true
      when jsonb_typeof(l -> 'x') is distinct from 'number' or jsonb_typeof(l -> 'y') is distinct from 'number'
           or jsonb_typeof(l -> 'raio') is distinct from 'number' then true
      else abs((l ->> 'x')::numeric) > 100000 or abs((l ->> 'y')::numeric) > 100000 or (l ->> 'raio')::numeric <= 0
    end
  ) then
    raise exception 'Luz inválida no mapa.' using errcode = '22023';
  end if;

  insert into public.map_scenes (campaign_id, name, grid_cell, position)
  values (p_campaign, coalesce(nullif(left(btrim(coalesce(p_name, '')), 60), ''), 'Mapa importado'), 1,
          coalesce((select max(position) + 1 from public.map_scenes where campaign_id = p_campaign), 0))
  returning id into v_id;

  if private.clean_url(p_url) is not null then
    insert into public.map_tokens (campaign_id, scene_id, label, kind, image_url, x, y, w, h, color)
    values (p_campaign, v_id, 'Mapa', 'mapa', private.clean_url(p_url), 0, 0, p_cols, greatest(0.25, p_rows), '#9b9ba5');
  end if;

  insert into public.map_walls (campaign_id, scene_id, kind, points, aberta)
  select p_campaign, v_id, w ->> 'kind', private.clean_points(w -> 'points', 2000),
         w ->> 'kind' = 'porta' and coalesce(w -> 'aberta' = 'true'::jsonb, false)
  from jsonb_array_elements(v_walls) w;

  insert into public.map_lights (campaign_id, scene_id, x, y, raio, cor, intensidade)
  select p_campaign, v_id, round((l ->> 'x')::numeric, 3), round((l ->> 'y')::numeric, 3), least(500, (l ->> 'raio')::numeric),
         private.clean_color(l ->> 'cor', '#ffffff'),
         case when jsonb_typeof(l -> 'intensidade') = 'number' then least(10, greatest(0, (l ->> 'intensidade')::numeric)) else 1 end
  from jsonb_array_elements(v_lights) l;

  return v_id;
end;
$$;

-- Abrir e fechar uma porta (por enquanto, o mestre).
create function public.set_map_door(p_wall uuid, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
begin
  select campaign_id into v_campaign from public.map_walls where id = p_wall and kind = 'porta';
  if v_campaign is null then
    raise exception 'Porta não encontrada.' using errcode = '22023';
  end if;
  perform private.require_master(v_campaign, 'Só o mestre abre e fecha as portas.');
  update public.map_walls set aberta = coalesce(p_open, false) where id = p_wall;
end;
$$;

-- Tirar as paredes, portas e luzes de uma cena (a imagem fica).
create function public.clear_map_structure(p_scene uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_walls integer;
  v_lights integer;
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre tira as paredes.');
  delete from public.map_walls where scene_id = p_scene;
  get diagnostics v_walls = row_count;
  delete from public.map_lights where scene_id = p_scene;
  get diagnostics v_lights = row_count;
  return v_walls + v_lights;
end;
$$;

revoke execute on function public.import_map_scene(uuid, text, text, real, real, jsonb, jsonb), public.set_map_door(uuid, boolean),
  public.clear_map_structure(uuid) from public, anon;
grant execute on function public.import_map_scene(uuid, text, text, real, real, jsonb, jsonb), public.set_map_door(uuid, boolean),
  public.clear_map_structure(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.map_walls, public.map_lights;
  end if;
end;
$$;

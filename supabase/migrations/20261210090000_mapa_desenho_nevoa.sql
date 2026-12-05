-- Mapa, fase 2: desenhos e áreas de efeito, névoa de guerra pintada pelo mestre, medida da régua por cena, e vida e
-- condições nos tokens.
--
-- Vida: a vida "de verdade" de cada token fica em map_token_notes (só o mestre lê). Token avulso: o mestre escreve lá.
-- Token de personagem: lá fica um espelho da vida da ficha (characters.vida_atual/vida_max, gravados por quem salva a
-- ficha). O que os jogadores veem é map_tokens.vida, uma projeção que o banco calcula conforme vida_visivel:
-- nada, só o estado (ileso, ferido, muito ferido, caído), a barra, ou a barra com os números. Assim o jogador nunca
-- recebe o número de um inimigo que o mestre quis esconder.
--
-- Condições (caído, envenenado…): do personagem (aparecem em todos os tokens dele) ou do token avulso.

-- ───────────────────────── Cenas: medida e névoa ─────────────────────────

alter table public.map_scenes
  add column fog boolean not null default false,
  -- Quanto vale um quadrado na régua (1,5 m; 5 ft…).
  add column square_size real not null default 1.5 check (square_size > 0 and square_size <= 10000),
  add column square_unit text not null default 'm' check (char_length(square_unit) between 1 and 8),
  -- Diagonal: 'igual' (cada passo diagonal vale um quadrado), 'alternada' (1, 2, 1, 2…), 'real' (régua de verdade).
  add column diagonal text not null default 'igual' check (diagonal in ('igual', 'alternada', 'real'));

create function public.set_scene_measure(p_scene uuid, p_size real, p_unit text, p_diagonal text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre muda a medida da cena.');
  if p_size is null or not (p_size > 0 and p_size <= 10000) then
    raise exception 'Escreva quanto vale um quadrado (maior que zero).' using errcode = '22023';
  end if;
  if p_diagonal not in ('igual', 'alternada', 'real') then
    raise exception 'Diagonal inválida.' using errcode = '22023';
  end if;
  update public.map_scenes
  set square_size = p_size,
      square_unit = coalesce(nullif(left(btrim(coalesce(p_unit, '')), 8), ''), 'm'),
      diagonal = p_diagonal,
      updated_at = now()
  where id = p_scene;
end;
$$;

create function public.set_scene_fog(p_scene uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre liga a névoa.');
  update public.map_scenes set fog = coalesce(p_on, false), updated_at = now() where id = p_scene;
end;
$$;

-- Lista de pontos [[x, y], …] em quadrados: confere o formato e arredonda (milésimo de quadrado basta).
create function private.clean_points(p_points jsonb, p_max integer) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_pt jsonb;
  v_x numeric;
  v_y numeric;
begin
  if p_points is null or jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) < 1 then
    raise exception 'Pontos inválidos.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_points) > p_max then
    raise exception 'Pontos demais (até %).', p_max using errcode = '22023';
  end if;
  for v_pt in select value from jsonb_array_elements(p_points) loop
    if jsonb_typeof(v_pt) <> 'array' or jsonb_array_length(v_pt) <> 2
       or jsonb_typeof(v_pt -> 0) <> 'number' or jsonb_typeof(v_pt -> 1) <> 'number' then
      raise exception 'Pontos inválidos.' using errcode = '22023';
    end if;
    v_x := (v_pt ->> 0)::numeric;
    v_y := (v_pt ->> 1)::numeric;
    if abs(v_x) > 100000 or abs(v_y) > 100000 then
      raise exception 'Ponto fora do mapa.' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_array(round(v_x, 3), round(v_y, 3)));
  end loop;
  return v_out;
end;
$$;

-- ───────────────────────── Desenhos e áreas ─────────────────────────

-- traco: desenho livre (vários pontos). linha, circulo, cone, quadrado: áreas de efeito, de [origem, ponta].
create table public.map_drawings (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  scene_id uuid not null references public.map_scenes (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  kind text not null check (kind in ('traco', 'linha', 'circulo', 'cone', 'quadrado')),
  points jsonb not null,
  color text not null check (color ~ '^#[0-9a-f]{6}$'),
  -- Em quadrados: a espessura do traço, ou a largura da área em linha.
  width real not null default 0.08 check (width between 0.01 and 50),
  -- Só o mestre vê (anotação do mestre no mapa).
  mestre boolean not null default false,
  created_at timestamptz not null default now()
);
create index map_drawings_scene_idx on public.map_drawings (scene_id, created_at);

alter table public.map_drawings enable row level security;
create policy "desenhos do mapa: mestre todos, jogadores os da cena mostrada" on public.map_drawings
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (not mestre and private.campaign_role(campaign_id, (select auth.uid())) is not null
        and scene_id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );
revoke all on public.map_drawings from anon, authenticated;
grant select on public.map_drawings to authenticated;

-- Quem joga (mestre e jogadores; espectador não) desenha. Jogador, só na cena mostrada.
create function public.add_map_drawing(p_scene uuid, p_kind text, p_points jsonb, p_color text, p_width real, p_mestre boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_master boolean;
  v_points jsonb;
  v_id uuid;
begin
  select campaign_id into v_campaign from public.map_scenes where id = p_scene;
  if v_campaign is null then
    raise exception 'Cena não encontrada.' using errcode = '22023';
  end if;
  v_master := private.is_campaign_master(v_campaign, v_user);
  if not v_master and (private.campaign_role(v_campaign, v_user) is distinct from 'jogador'
                       or p_scene is distinct from (select map_scene_id from public.campaigns where id = v_campaign)) then
    raise exception 'Só quem joga desenha, e só na cena mostrada.' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('traco', 'linha', 'circulo', 'cone', 'quadrado') then
    raise exception 'Tipo de desenho inválido.' using errcode = '22023';
  end if;
  v_points := private.clean_points(p_points, case when p_kind = 'traco' then 2000 else 2 end);
  if p_kind <> 'traco' and jsonb_array_length(v_points) <> 2 then
    raise exception 'Área precisa de origem e ponta.' using errcode = '22023';
  end if;
  if (select count(*) from public.map_drawings where scene_id = p_scene) >= 3000 then
    raise exception 'Esta cena já tem desenhos demais. Apague alguns.' using errcode = '22023';
  end if;
  insert into public.map_drawings (campaign_id, scene_id, author_id, kind, points, color, width, mestre)
  values (v_campaign, p_scene, v_user, p_kind, v_points, private.clean_color(p_color, '#e8e4dc'),
          least(50, greatest(0.01, coalesce(p_width, 0.08))), v_master and coalesce(p_mestre, false))
  returning id into v_id;
  return v_id;
end;
$$;

-- Apagar (borracha, desfazer): o mestre apaga qualquer um; cada um, os seus.
create function public.remove_map_drawings(p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_n integer;
begin
  with gone as (
    delete from public.map_drawings d
    where d.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:500])
      and (d.author_id = v_user or private.is_campaign_master(d.campaign_id, v_user))
    returning 1
  )
  select count(*) into v_n from gone;
  return v_n;
end;
$$;

-- Limpar a cena: os meus desenhos, ou (mestre) os de todo mundo.
create function public.clear_map_drawings(p_scene uuid, p_everyone boolean default false) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_n integer;
begin
  if coalesce(p_everyone, false) then
    perform private.require_master(v_campaign, 'Só o mestre apaga os desenhos de todos.');
  end if;
  with gone as (
    delete from public.map_drawings
    where scene_id = p_scene and (coalesce(p_everyone, false) or author_id = v_user)
    returning 1
  )
  select count(*) into v_n from gone;
  return v_n;
end;
$$;

-- ───────────────────────── Névoa ─────────────────────────

-- Pinceladas da névoa, em ordem: a cena começa coberta e cada uma revela ou esconde de novo. "tudo" zera a lista.
create table public.map_fog (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  scene_id uuid not null references public.map_scenes (id) on delete cascade,
  mode text not null check (mode in ('revelar', 'esconder')),
  shape text not null check (shape in ('pincel', 'retangulo', 'tudo')),
  points jsonb not null default '[]',
  -- Pincel: raio em quadrados.
  radius real not null default 0 check (radius between 0 and 1000),
  created_at timestamptz not null default now()
);
create index map_fog_scene_idx on public.map_fog (scene_id, id);

alter table public.map_fog enable row level security;
create policy "névoa: mestre todas, jogadores a da cena mostrada" on public.map_fog
  for select to authenticated using (
    private.is_campaign_master(campaign_id, (select auth.uid()))
    or (private.campaign_role(campaign_id, (select auth.uid())) is not null
        and scene_id = (select c.map_scene_id from public.campaigns c where c.id = campaign_id))
  );
revoke all on public.map_fog from anon, authenticated;
grant select on public.map_fog to authenticated;

create function public.add_fog(p_scene uuid, p_mode text, p_shape text, p_points jsonb, p_radius real default 0) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.map_scenes where id = p_scene);
  v_points jsonb := '[]'::jsonb;
  v_id bigint;
begin
  perform private.require_master(v_campaign, 'Só o mestre mexe na névoa.');
  if p_mode is null or p_mode not in ('revelar', 'esconder') or p_shape is null or p_shape not in ('pincel', 'retangulo', 'tudo') then
    raise exception 'Névoa inválida.' using errcode = '22023';
  end if;
  if p_shape = 'tudo' then
    -- Revelar ou esconder tudo: o que veio antes deixa de importar.
    delete from public.map_fog where scene_id = p_scene;
  else
    v_points := private.clean_points(p_points, case when p_shape = 'pincel' then 2000 else 2 end);
    if p_shape = 'retangulo' and jsonb_array_length(v_points) <> 2 then
      raise exception 'Retângulo precisa de dois cantos.' using errcode = '22023';
    end if;
    if p_shape = 'pincel' and not (coalesce(p_radius, 0) > 0) then
      raise exception 'Pincel precisa de um tamanho.' using errcode = '22023';
    end if;
    if (select count(*) from public.map_fog where scene_id = p_scene) >= 5000 then
      raise exception 'A névoa desta cena tem pinceladas demais. Use "Revelar tudo" ou "Esconder tudo" para recomeçar.' using errcode = '22023';
    end if;
  end if;
  insert into public.map_fog (campaign_id, scene_id, mode, shape, points, radius)
  values (v_campaign, p_scene, p_mode, p_shape, v_points, case when p_shape = 'pincel' then least(1000, p_radius) else 0 end)
  returning id into v_id;
  return v_id;
end;
$$;

-- Desfazer a última pincelada da névoa.
create function public.undo_fog(p_scene uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_scenes where id = p_scene), 'Só o mestre mexe na névoa.');
  delete from public.map_fog where id = (select max(id) from public.map_fog where scene_id = p_scene);
end;
$$;

-- ───────────────────────── Vida e condições ─────────────────────────

alter table public.characters
  -- Vida lida da ficha por quem a salva (o dono ou o mestre); null = a ficha não tem vida.
  add column vida_atual integer check (vida_atual between -9999 and 99999),
  add column vida_max integer check (vida_max between 0 and 99999),
  add column condicoes text[] not null default '{}' check (cardinality(condicoes) <= 12);
grant insert (vida_atual, vida_max), update (vida_atual, vida_max) on public.characters to authenticated;

alter table public.map_tokens
  -- Quanto da vida os jogadores veem; null = automático (personagem de jogador: números; o resto: só o mestre).
  add column vida_visivel text check (vida_visivel in ('mestre', 'estado', 'barra', 'numeros')),
  -- O que os jogadores veem (calculado pelo banco): {estado}, {pct} ou {pct, atual, max}; null = nada.
  add column vida jsonb,
  add column condicoes text[] not null default '{}' check (cardinality(condicoes) <= 12);

-- Estado: 0 ileso, 1 ferido (mais da metade), 2 muito ferido, 3 caído (zero ou menos).
create function private.vida_publica(p_mode text, p_hp integer, p_max integer) returns jsonb
language sql immutable set search_path = '' as $$
  select case
    when p_mode is null or p_mode = 'mestre' or p_max is null or p_max <= 0 then null
    when p_mode = 'estado' then jsonb_build_object('estado',
      case when coalesce(p_hp, p_max) >= p_max then 0
           when coalesce(p_hp, p_max) * 2 > p_max then 1
           when coalesce(p_hp, p_max) > 0 then 2
           else 3 end)
    when p_mode = 'barra' then jsonb_build_object('pct', greatest(0, least(100, round(100.0 * coalesce(p_hp, p_max) / p_max)))::integer)
    else jsonb_build_object('pct', greatest(0, least(100, round(100.0 * coalesce(p_hp, p_max) / p_max)))::integer,
                            'atual', coalesce(p_hp, p_max), 'max', p_max)
  end
$$;

-- Antes de gravar o token: recalcula a vida que os jogadores veem; token novo de personagem já nasce com as condições dele.
create function private.token_vida() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
  v_hp integer;
  v_max integer;
begin
  if new.character_id is not null then
    select kind into v_kind from public.characters where id = new.character_id;
    if tg_op = 'INSERT' then
      new.condicoes := coalesce((select condicoes from public.characters where id = new.character_id), '{}');
    end if;
  end if;
  select hp, hp_max into v_hp, v_max from public.map_token_notes where token_id = new.id;
  new.vida := private.vida_publica(coalesce(new.vida_visivel, case when v_kind = 'pc' then 'numeros' else 'mestre' end), v_hp, v_max);
  return new;
end;
$$;
create trigger token_vida before insert or update of vida_visivel, vida, character_id on public.map_tokens
  for each row execute function private.token_vida();

-- Token novo de personagem: a vida da ficha vai para as notas (o espelho que o mestre vê).
create function private.token_from_character() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.map_token_notes (token_id, campaign_id, hp, hp_max)
  select new.id, new.campaign_id, c.vida_atual, c.vida_max from public.characters c
  where c.id = new.character_id and c.vida_max is not null
  on conflict (token_id) do update set hp = excluded.hp, hp_max = excluded.hp_max, updated_at = now();
  return null;
end;
$$;
create trigger token_from_character after insert on public.map_tokens
  for each row when (new.character_id is not null) execute function private.token_from_character();

-- Vida das notas mudou: o token recalcula o que mostra (o "set vida" só dispara o gatilho de antes).
create function private.notes_touch_token() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.hp is distinct from old.hp or new.hp_max is distinct from old.hp_max then
    update public.map_tokens set vida = null where id = new.token_id;
  end if;
  return null;
end;
$$;
create trigger notes_touch_token after insert or update on public.map_token_notes
  for each row execute function private.notes_touch_token();

-- Ficha mudou de vida, de tipo ou de condições: espelha em todos os tokens do personagem.
create function private.character_to_tokens() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.vida_atual is distinct from old.vida_atual or new.vida_max is distinct from old.vida_max then
    insert into public.map_token_notes (token_id, campaign_id, hp, hp_max)
    select t.id, t.campaign_id, new.vida_atual, new.vida_max from public.map_tokens t where t.character_id = new.id
    on conflict (token_id) do update set hp = excluded.hp, hp_max = excluded.hp_max, updated_at = now();
  end if;
  if new.kind is distinct from old.kind then
    update public.map_tokens set vida = null where character_id = new.id;
  end if;
  if new.condicoes is distinct from old.condicoes then
    update public.map_tokens set condicoes = new.condicoes where character_id = new.id;
  end if;
  return null;
end;
$$;
create trigger character_to_tokens after update of vida_atual, vida_max, kind, condicoes on public.characters
  for each row execute function private.character_to_tokens();

-- Notas de token de personagem: a vida é a da ficha (espelho); o mestre só escreve o texto.
create or replace function public.set_token_notes(p_token uuid, p_notes text, p_hp integer, p_hp_max integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
  v_character uuid;
begin
  select campaign_id, character_id into v_campaign, v_character from public.map_tokens where id = p_token;
  perform private.require_master(v_campaign, 'Só o mestre anota nas fichas.');
  if v_character is not null then
    insert into public.map_token_notes (token_id, campaign_id, notes, hp, hp_max)
    select p_token, v_campaign, left(coalesce(p_notes, ''), 2000), c.vida_atual, c.vida_max from public.characters c where c.id = v_character
    on conflict (token_id) do update set notes = excluded.notes, updated_at = now();
    return;
  end if;
  insert into public.map_token_notes (token_id, campaign_id, notes, hp, hp_max)
  values (p_token, v_campaign, left(coalesce(p_notes, ''), 2000), p_hp, p_hp_max)
  on conflict (token_id) do update set notes = excluded.notes, hp = excluded.hp, hp_max = excluded.hp_max, updated_at = now();
end;
$$;

-- Só a vida (botões −/+ do mestre), sem mexer nas notas. Token de personagem: muda na ficha? Não: a ficha é a fonte,
-- então aqui só tokens avulsos.
create function public.set_token_hp(p_token uuid, p_hp integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
  v_character uuid;
begin
  select campaign_id, character_id into v_campaign, v_character from public.map_tokens where id = p_token;
  perform private.require_master(v_campaign, 'Só o mestre muda a vida das fichas.');
  if v_character is not null then
    raise exception 'A vida deste token vem da ficha do personagem.' using errcode = '22023';
  end if;
  update public.map_token_notes set hp = greatest(-9999, least(99999, p_hp)), updated_at = now() where token_id = p_token;
end;
$$;

create function public.set_token_vida_visivel(p_token uuid, p_mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre escolhe quem vê a vida.');
  if p_mode is not null and p_mode not in ('mestre', 'estado', 'barra', 'numeros') then
    raise exception 'Opção inválida.' using errcode = '22023';
  end if;
  update public.map_tokens set vida_visivel = p_mode where id = p_token;
end;
$$;

-- Condições: nomes curtos (envenenado, caido…), sem repetir, até 12.
create function private.clean_conditions(p text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x order by x), '{}')
  from (select distinct lower(btrim(x)) as x from unnest(coalesce(p, '{}')) as u (x)
        where lower(btrim(x)) ~ '^[a-z0-9_-]{1,24}$' limit 12) s
$$;

-- Do personagem: o dono ou o mestre.
create function public.set_character_conditions(p_character uuid, p_conditions text[]) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_char public.characters;
  v_out text[] := private.clean_conditions(p_conditions);
begin
  select * into v_char from public.characters where id = p_character;
  if v_char.id is null or (v_char.owner_id is distinct from v_user and not private.is_campaign_master(v_char.campaign_id, v_user)) then
    raise exception 'Só o dono (ou o mestre) muda as condições deste personagem.' using errcode = '42501';
  end if;
  update public.characters set condicoes = v_out where id = p_character;
  return v_out;
end;
$$;

-- Do token: de personagem, muda no personagem (vale para todos os tokens dele); avulso, só o mestre.
create function public.set_token_conditions(p_token uuid, p_conditions text[]) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
  v_character uuid;
  v_out text[] := private.clean_conditions(p_conditions);
begin
  select campaign_id, character_id into v_campaign, v_character from public.map_tokens where id = p_token;
  if v_campaign is null then
    raise exception 'Token não encontrado.' using errcode = '22023';
  end if;
  if v_character is not null then
    return public.set_character_conditions(v_character, v_out);
  end if;
  perform private.require_master(v_campaign, 'Só o mestre muda as condições deste token.');
  update public.map_tokens set condicoes = v_out where id = p_token;
  return v_out;
end;
$$;

-- Os tokens que já existem passam a mostrar a vida das notas.
update public.map_tokens set vida = null;

-- ───────────────────────── Permissões e tempo real ─────────────────────────

revoke execute on function
  public.set_scene_measure(uuid, real, text, text), public.set_scene_fog(uuid, boolean),
  public.add_map_drawing(uuid, text, jsonb, text, real, boolean), public.remove_map_drawings(uuid[]),
  public.clear_map_drawings(uuid, boolean), public.add_fog(uuid, text, text, jsonb, real), public.undo_fog(uuid),
  public.set_token_hp(uuid, integer), public.set_token_vida_visivel(uuid, text),
  public.set_character_conditions(uuid, text[]), public.set_token_conditions(uuid, text[])
from public, anon;
grant execute on function
  public.set_scene_measure(uuid, real, text, text), public.set_scene_fog(uuid, boolean),
  public.add_map_drawing(uuid, text, jsonb, text, real, boolean), public.remove_map_drawings(uuid[]),
  public.clear_map_drawings(uuid, boolean), public.add_fog(uuid, text, text, jsonb, real), public.undo_fog(uuid),
  public.set_token_hp(uuid, integer), public.set_token_vida_visivel(uuid, text),
  public.set_character_conditions(uuid, text[]), public.set_token_conditions(uuid, text[])
to authenticated;
revoke execute on function private.clean_points(jsonb, integer), private.vida_publica(text, integer, integer),
  private.clean_conditions(text[]) from public, anon;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.map_drawings, public.map_fog;
  end if;
end;
$$;

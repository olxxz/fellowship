-- Mapa simples da Mesa: uma imagem por campanha, grade opcional e fichas (tokens) que se movem em tempo real.
-- O mestre põe o mapa, cria e move qualquer ficha; o jogador move só as fichas dos personagens dele.

alter table public.campaigns
  add column map_url text,
  -- Colunas da grade (quadrados) sobre a largura do mapa; null = sem grade.
  add column map_grid integer check (map_grid between 4 and 60),
  -- Mostrar o mapa (ou os cards) no palco da Mesa.
  add column map_on boolean not null default false;

create table public.map_tokens (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid references public.characters (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  color text not null default '#d4a24c' check (color ~ '^#[0-9a-f]{6}$'),
  -- Posição relativa ao mapa (0 a 1), para valer em qualquer tamanho de tela.
  x real not null default 0.5 check (x between 0 and 1),
  y real not null default 0.5 check (y between 0 and 1),
  updated_at timestamptz not null default now()
);
create index map_tokens_campaign_idx on public.map_tokens (campaign_id);

alter table public.map_tokens enable row level security;
create policy "fichas do mapa: quem joga vê" on public.map_tokens
  for select to authenticated using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
revoke all on public.map_tokens from anon, authenticated;
grant select on public.map_tokens to authenticated;

-- Mestre: mapa, grade e mostrar ou não.
create function public.set_campaign_map(p_campaign uuid, p_url text, p_grid integer, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre muda o mapa.' using errcode = '42501';
  end if;
  if p_grid is not null and p_grid not between 4 and 60 then
    raise exception 'A grade vai de 4 a 60 colunas.' using errcode = '22023';
  end if;
  update public.campaigns set map_url = nullif(btrim(coalesce(p_url, '')), ''), map_grid = p_grid, map_on = coalesce(p_on, map_on)
  where id = p_campaign;
end;
$$;

-- Mestre: põe no mapa uma ficha para cada personagem que ainda não tem (jogadores e NPCs revelados).
create function public.add_character_tokens(p_campaign uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre põe fichas no mapa.' using errcode = '42501';
  end if;
  with novos as (
    select c.id, c.name, c.color, row_number() over (order by c.created_at) - 1 as n
    from public.characters c
    where c.campaign_id = p_campaign and (c.kind = 'pc' or c.revealed)
      and not exists (select 1 from public.map_tokens t where t.character_id = c.id)
  )
  insert into public.map_tokens (campaign_id, character_id, label, color, x, y)
  select p_campaign, id, left(name, 40), color, 0.1 + ((n % 8) * 0.1), 0.85 - ((n / 8) * 0.1) from novos;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Mestre: ficha avulsa (monstro, marcador).
create function public.add_map_token(p_campaign uuid, p_label text, p_color text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre põe fichas no mapa.' using errcode = '42501';
  end if;
  insert into public.map_tokens (campaign_id, label, color)
  values (p_campaign, left(btrim(p_label), 40), case when lower(coalesce(p_color, '')) ~ '^#[0-9a-f]{6}$' then lower(p_color) else '#9b9ba5' end)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.remove_map_token(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
begin
  select campaign_id into v_campaign from public.map_tokens where id = p_token;
  if v_campaign is null or not private.is_campaign_master(v_campaign, (select auth.uid())) then
    raise exception 'Só o mestre tira fichas do mapa.' using errcode = '42501';
  end if;
  delete from public.map_tokens where id = p_token;
end;
$$;

-- Mover: o mestre move qualquer ficha; o jogador, as dos personagens dele.
create function public.move_map_token(p_token uuid, p_x real, p_y real) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_owner uuid;
begin
  select t.campaign_id, c.owner_id into v_campaign, v_owner
  from public.map_tokens t left join public.characters c on c.id = t.character_id
  where t.id = p_token;
  if v_campaign is null then
    raise exception 'Ficha não encontrada.' using errcode = '22023';
  end if;
  if not private.is_campaign_master(v_campaign, v_user) and (v_owner is null or v_owner <> v_user) then
    raise exception 'Você só move as fichas dos seus personagens.' using errcode = '42501';
  end if;
  update public.map_tokens set x = least(1, greatest(0, p_x)), y = least(1, greatest(0, p_y)), updated_at = now() where id = p_token;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.map_tokens;
  end if;
end;
$$;

revoke execute on function public.set_campaign_map(uuid, text, integer, boolean), public.add_character_tokens(uuid),
  public.add_map_token(uuid, text, text), public.remove_map_token(uuid), public.move_map_token(uuid, real, real) from public, anon;
grant execute on function public.set_campaign_map(uuid, text, integer, boolean), public.add_character_tokens(uuid),
  public.add_map_token(uuid, text, text), public.remove_map_token(uuid), public.move_map_token(uuid, real, real) to authenticated;

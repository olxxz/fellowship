-- Iniciativa e turnos. Um combate por cena (ou conjunto, sem cena, para duas brigas na mesma ordem).
-- Ordem: iniciativa (maior primeiro), depois a posição. O mestre controla; o jogador põe a iniciativa do
-- próprio personagem.

create table public.combats (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  -- Cena do mapa (null = combate conjunto, de várias cenas).
  scene_id uuid references public.map_scenes (id) on delete cascade,
  round integer not null default 1,
  turn integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index combats_scene_idx on public.combats (campaign_id, coalesce(scene_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.combatants (
  id uuid primary key default gen_random_uuid(),
  combat_id uuid not null references public.combats (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  token_id uuid references public.map_tokens (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  label text not null check (char_length(label) between 1 and 40),
  color text not null default '#9b9ba5' check (color ~ '^#[0-9a-f]{6}$'),
  initiative integer,
  position integer not null default 0,
  -- Escondido dos jogadores (inimigo que ainda não apareceu).
  hidden boolean not null default false
);
create index combatants_combat_idx on public.combatants (combat_id);

alter table public.combats enable row level security;
create policy "combates: quem joga vê" on public.combats for select to authenticated using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
alter table public.combatants enable row level security;
create policy "combatentes: quem joga vê (escondidos só o mestre)" on public.combatants for select to authenticated using (
  private.is_campaign_master(campaign_id, (select auth.uid())) or (not hidden and private.campaign_role(campaign_id, (select auth.uid())) is not null)
);
revoke all on public.combats, public.combatants from anon, authenticated;
grant select on public.combats, public.combatants to authenticated;

-- Começar (ou abrir o que já existe) o combate de uma cena (ou o conjunto, p_scene null), com as fichas da cena.
create function public.start_combat(p_campaign uuid, p_scene uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master(p_campaign, 'Só o mestre começa o combate.');
  select id into v_id from public.combats where campaign_id = p_campaign and scene_id is not distinct from p_scene;
  if v_id is null then
    insert into public.combats (campaign_id, scene_id) values (p_campaign, p_scene) returning id into v_id;
  end if;
  insert into public.combatants (combat_id, campaign_id, token_id, character_id, label, color, hidden, position)
  select v_id, p_campaign, t.id, t.character_id, t.label, t.color, t.hidden, row_number() over (order by t.label)
  from public.map_tokens t
  where p_scene is not null and t.scene_id = p_scene and t.kind = 'ficha'
    and not exists (select 1 from public.combatants c where c.combat_id = v_id and c.token_id = t.id);
  return v_id;
end;
$$;

create function public.add_combatant(p_combat uuid, p_label text, p_color text, p_token uuid, p_character uuid, p_hidden boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid := (select campaign_id from public.combats where id = p_combat);
  v_id uuid;
begin
  perform private.require_master(v_campaign, 'Só o mestre põe gente no combate.');
  insert into public.combatants (combat_id, campaign_id, token_id, character_id, label, color, hidden, position)
  values (p_combat, v_campaign, p_token, p_character, coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), 'Combatente'), private.clean_color(p_color, '#9b9ba5'),
          coalesce(p_hidden, false), coalesce((select max(position) + 1 from public.combatants where combat_id = p_combat), 0))
  returning id into v_id;
  return v_id;
end;
$$;

-- Iniciativa: o mestre põe de qualquer um; o jogador, do próprio personagem.
create function public.set_initiative(p_combatant uuid, p_value integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_c public.combatants;
  v_owner uuid;
begin
  select * into v_c from public.combatants where id = p_combatant;
  if v_c.id is null then
    raise exception 'Combatente não encontrado.' using errcode = '22023';
  end if;
  select owner_id into v_owner from public.characters where id = v_c.character_id;
  if not private.is_campaign_master(v_c.campaign_id, v_user) and (v_owner is null or v_owner <> v_user) then
    raise exception 'Você só põe a iniciativa do seu personagem.' using errcode = '42501';
  end if;
  update public.combatants set initiative = p_value where id = p_combatant;
end;
$$;

create function public.update_combatant(p_combatant uuid, p_label text, p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.combatants where id = p_combatant), 'Só o mestre edita o combate.');
  update public.combatants set label = coalesce(nullif(left(btrim(coalesce(p_label, '')), 40), ''), label), hidden = coalesce(p_hidden, hidden) where id = p_combatant;
end;
$$;

create function public.remove_combatant(p_combatant uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.combatants where id = p_combatant), 'Só o mestre tira gente do combate.');
  delete from public.combatants where id = p_combatant;
end;
$$;

-- Próximo turno (p_step 1) ou voltar (-1). Ao passar do último, começa a rodada seguinte.
create function public.advance_turn(p_combat uuid, p_step integer default 1) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_combat public.combats;
  v_count integer;
  v_turn integer;
  v_round integer;
begin
  select * into v_combat from public.combats where id = p_combat;
  perform private.require_master(v_combat.campaign_id, 'Só o mestre passa o turno.');
  select count(*) into v_count from public.combatants where combat_id = p_combat;
  if v_count = 0 then
    return;
  end if;
  v_turn := v_combat.turn + coalesce(p_step, 1);
  v_round := v_combat.round;
  if v_turn >= v_count then
    v_turn := 0;
    v_round := v_round + 1;
  elsif v_turn < 0 then
    v_turn := v_count - 1;
    v_round := greatest(1, v_round - 1);
  end if;
  update public.combats set turn = v_turn, round = v_round where id = p_combat;
end;
$$;

create function public.end_combat(p_combat uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.combats where id = p_combat), 'Só o mestre encerra o combate.');
  delete from public.combats where id = p_combat;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.combats, public.combatants;
  end if;
end;
$$;

revoke execute on function public.start_combat(uuid, uuid), public.add_combatant(uuid, text, text, uuid, uuid, boolean), public.set_initiative(uuid, integer),
  public.update_combatant(uuid, text, boolean), public.remove_combatant(uuid), public.advance_turn(uuid, integer), public.end_combat(uuid) from public, anon;
grant execute on function public.start_combat(uuid, uuid), public.add_combatant(uuid, text, text, uuid, uuid, boolean), public.set_initiative(uuid, integer),
  public.update_combatant(uuid, text, boolean), public.remove_combatant(uuid), public.advance_turn(uuid, integer), public.end_combat(uuid) to authenticated;

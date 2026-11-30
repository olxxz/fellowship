-- Ficha é de quem joga: o jogador vê e edita só a própria (e o mestre, todas). Dos outros personagens, a mesa só
-- precisa do rosto: nome, cor e retrato, que vêm por campaign_character_cards (sem a ficha).
drop policy if exists "personagens: quem joga vê (NPC escondido só o mestre)" on public.characters;
create policy "personagens: dono e mestre veem a ficha" on public.characters
  for select to authenticated using (
    owner_id = (select auth.uid()) or private.is_campaign_master(campaign_id, (select auth.uid()))
  );

-- Rosto dos personagens da campanha (PCs e NPCs revelados) para quem é da campanha, sem a ficha.
create function public.campaign_character_cards(p_campaign uuid)
returns table (id uuid, campaign_id uuid, owner_id uuid, kind text, name text, color text, portrait_url text, revealed boolean, number integer, template text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.campaign_id, c.owner_id, c.kind, c.name, c.color, c.portrait_url, c.revealed, c.number, c.template, c.updated_at
  from public.characters c
  where c.campaign_id = p_campaign
    and private.campaign_role(p_campaign, (select auth.uid())) is not null
    and (c.kind = 'pc' or c.revealed or private.is_campaign_master(p_campaign, (select auth.uid())))
  order by c.created_at
$$;

-- O jogador põe o token do próprio personagem na cena mostrada (uma vez por cena; o mestre põe qualquer um).
create function public.place_my_token(p_character uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_char public.characters;
  v_scene uuid;
  v_id uuid;
  v_x real;
  v_y real;
begin
  select * into v_char from public.characters where id = p_character;
  if v_char.id is null or (v_char.owner_id is distinct from v_user and not private.is_campaign_master(v_char.campaign_id, v_user)) then
    raise exception 'Só o dono (ou o mestre) põe este token.' using errcode = '42501';
  end if;
  select map_scene_id into v_scene from public.campaigns where id = v_char.campaign_id;
  if v_scene is null then
    raise exception 'Nenhuma cena está sendo mostrada no mapa.' using errcode = '22023';
  end if;
  select id into v_id from public.map_tokens where scene_id = v_scene and character_id = v_char.id limit 1;
  if v_id is not null then
    return v_id;
  end if;
  select coalesce(round(avg(x)) + 1.5, 10.5), coalesce(round(avg(y)) + 0.5, 6.5) into v_x, v_y
  from public.map_tokens where scene_id = v_scene and kind <> 'mapa';
  insert into public.map_tokens (campaign_id, scene_id, character_id, label, color, x, y, hidden)
  values (v_char.campaign_id, v_scene, v_char.id, left(v_char.name, 40), v_char.color, v_x, v_y, v_char.kind = 'npc' and not v_char.revealed)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.campaign_character_cards(uuid), public.place_my_token(uuid) from public, anon;
grant execute on function public.campaign_character_cards(uuid), public.place_my_token(uuid) to authenticated;

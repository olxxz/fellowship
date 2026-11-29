-- Falas no ingame como personagem (o Bjørn fala, não a conta) e o dono do Cenário escolhendo o próprio papel
-- numa campanha (pode jogar em vez de mestrar).

alter table public.messages add column character_id uuid references public.characters (id) on delete set null;
grant insert (character_id) on public.messages to authenticated;

-- Só fala como um personagem quem é dono dele ou mestre da campanha, e só no canal da campanha dele.
create function private.check_message_character() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_char public.characters;
  v_campaign uuid;
begin
  if new.character_id is null then
    return new;
  end if;
  select * into v_char from public.characters where id = new.character_id;
  select campaign_id into v_campaign from public.channels where id = new.channel_id;
  if v_char.id is null or v_campaign is distinct from v_char.campaign_id
     or (v_char.owner_id is distinct from new.author_id and not private.is_campaign_master(v_char.campaign_id, new.author_id)) then
    raise exception 'Você não pode falar como esse personagem.' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger check_message_character before insert on public.messages for each row execute function private.check_message_character();

-- Papel: o que estiver na lista da campanha vale; sem linha na lista, o dono do Cenário é mestre.
create or replace function private.campaign_role(p_campaign uuid, p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select role from public.campaign_members where campaign_id = p_campaign and user_id = p_user),
    (select 'mestre' from public.campaigns c join public.spaces s on s.id = c.space_id where c.id = p_campaign and s.owner_id = p_user)
  )
$$;

-- O dono do Cenário escolhe o próprio papel em qualquer campanha dele (e pode voltar a ser mestre quando quiser).
create function public.set_my_campaign_role(p_campaign uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if not exists (select 1 from public.campaigns c join public.spaces s on s.id = c.space_id where c.id = p_campaign and s.owner_id = v_user) then
    raise exception 'Só o dono do Cenário escolhe o próprio papel assim.' using errcode = '42501';
  end if;
  if p_role not in ('mestre', 'jogador', 'espectador') then
    raise exception 'Papel inválido.' using errcode = '22023';
  end if;
  insert into public.campaign_members (campaign_id, user_id, role) values (p_campaign, v_user, p_role)
  on conflict (campaign_id, user_id) do update set role = excluded.role;
end;
$$;

revoke execute on function public.set_my_campaign_role(uuid, text) from public, anon;
grant execute on function public.set_my_campaign_role(uuid, text) to authenticated;

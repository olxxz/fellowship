-- Início e sessões: símbolo no ícone do Cenário, próxima sessão marcada e "chamar o grupo" (a sessão está
-- começando: avisa todo mundo, mas ainda não abre a sessão, então nada conta nem é gravado).

alter table public.spaces add column icon_symbol text check (icon_symbol is null or icon_symbol ~ '^[a-zA-Z]{1,24}$');
grant update (icon_symbol) on public.spaces to authenticated;

alter table public.campaigns
  add column next_session_at timestamptz,
  add column calling_at timestamptz;

-- Mestre: marca (ou desmarca, com null) a próxima sessão.
create function public.set_next_session(p_campaign uuid, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre marca a sessão.' using errcode = '42501';
  end if;
  if p_at is not null and p_at < now() - interval '1 hour' then
    raise exception 'Escolha uma data no futuro.' using errcode = '22023';
  end if;
  update public.campaigns set next_session_at = p_at where id = p_campaign;
end;
$$;

-- Mestre: chama o grupo (a sessão está começando). Vale por 3 horas ou até a sessão abrir.
create function public.call_session(p_campaign uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre chama o grupo.' using errcode = '42501';
  end if;
  if exists (select 1 from public.campaign_sessions where campaign_id = p_campaign and ended_at is null) then
    raise exception 'A sessão já está aberta.' using errcode = '22023';
  end if;
  update public.campaigns set calling_at = now() where id = p_campaign;
end;
$$;

create function public.cancel_call(p_campaign uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre cancela a chamada.' using errcode = '42501';
  end if;
  update public.campaigns set calling_at = null where id = p_campaign;
end;
$$;

-- Abrir a sessão encerra a chamada e a marcação (a sessão marcada aconteceu).
create or replace function public.start_session(p_campaign uuid, p_title text default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_number integer;
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre abre a sessão.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_title, '')) > 80 then
    raise exception 'O título da sessão vai até 80 caracteres.' using errcode = '22023';
  end if;
  update public.campaign_sessions set ended_at = now() where campaign_id = p_campaign and ended_at is null;
  select coalesce(max(number), 0) + 1 into v_number from public.campaign_sessions where campaign_id = p_campaign;
  insert into public.campaign_sessions (campaign_id, number, title) values (p_campaign, v_number, nullif(btrim(coalesce(p_title, '')), ''));
  update public.campaigns set calling_at = null,
    next_session_at = case when next_session_at < now() + interval '12 hours' then null else next_session_at end
  where id = p_campaign;
  return v_number;
end;
$$;

-- Avisos da chamada: todos da campanha menos quem chamou (só o servidor usa).
create function public.session_call_targets(p_campaign uuid, p_caller uuid)
returns table (endpoint text, p256dh text, auth text, title text, body text, url text)
language sql stable security definer set search_path = '' as $$
  select s.endpoint, s.p256dh, s.auth,
    c.name,
    coalesce((select p.display_name from public.profiles p where p.id = p_caller), 'O mestre') || ' está chamando para a sessão. Entre na Mesa!',
    '/c/' || c.space_id || '/k/' || c.id
  from public.campaigns c
  join public.campaign_members m on m.campaign_id = c.id and m.user_id <> p_caller
  join public.push_subscriptions s on s.user_id = m.user_id
  where c.id = p_campaign;
$$;

revoke execute on function public.set_next_session(uuid, timestamptz), public.call_session(uuid), public.cancel_call(uuid) from public, anon;
grant execute on function public.set_next_session(uuid, timestamptz), public.call_session(uuid), public.cancel_call(uuid) to authenticated;
revoke execute on function public.session_call_targets(uuid, uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.session_call_targets(uuid, uuid) to service_role;
  end if;
end;
$$;

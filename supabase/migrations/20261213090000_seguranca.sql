-- Ferramentas de segurança da mesa.
-- Linhas e véus: o que não aparece no jogo (linha) e o que acontece "fora da cena" (véu). Qualquer um da campanha
-- põe, anônimo por padrão; anônimo de verdade: ninguém (nem o mestre) lê quem escreveu, só quem escreveu sabe que é seu.
-- Cartão X: qualquer um toca e todos veem um aviso para pular ou mudar a cena, sem saber quem tocou.

create table public.campaign_safety (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  kind text not null check (kind in ('linha', 'veu')),
  body text not null check (char_length(body) between 1 and 140),
  -- Guardado só para "é meu" (tirar o próprio); a leitura passa pelas funções abaixo, que não o mostram se anônimo.
  author_id uuid references public.profiles (id) on delete set null,
  anonymous boolean not null default true,
  created_at timestamptz not null default now()
);
create index campaign_safety_campaign on public.campaign_safety (campaign_id, created_at);
alter table public.campaign_safety enable row level security;
-- Sem políticas e sem permissões: só as funções leem e escrevem (é o que garante o anonimato).
revoke all on public.campaign_safety from anon, authenticated;

create function public.safety_list(p_campaign uuid)
returns table (id uuid, kind text, body text, author_name text, mine boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if private.campaign_role(p_campaign, v_user) is null then
    raise exception 'Só quem está na campanha vê as linhas e os véus.' using errcode = '42501';
  end if;
  return query
    select s.id, s.kind, s.body,
      case when s.anonymous then null else p.display_name end,
      s.author_id is not distinct from v_user,
      s.created_at
    from public.campaign_safety s
    left join public.profiles p on p.id = s.author_id
    where s.campaign_id = p_campaign
    order by s.kind, s.created_at;
end;
$$;

create function public.add_safety(p_campaign uuid, p_kind text, p_body text, p_anonymous boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if private.campaign_role(p_campaign, v_user) is null then
    raise exception 'Só quem está na campanha põe linhas e véus.' using errcode = '42501';
  end if;
  if p_kind not in ('linha', 'veu') then
    raise exception 'Escolha linha ou véu.' using errcode = '22023';
  end if;
  if char_length(v_body) not between 1 and 140 then
    raise exception 'Escreva de 1 a 140 caracteres.' using errcode = '22023';
  end if;
  if (select count(*) from public.campaign_safety where campaign_id = p_campaign) >= 200 then
    raise exception 'A lista chegou a 200 itens.' using errcode = '22023';
  end if;
  insert into public.campaign_safety (campaign_id, kind, body, author_id, anonymous)
  values (p_campaign, p_kind, v_body, v_user, coalesce(p_anonymous, true))
  returning campaign_safety.id into v_id;
  return v_id;
end;
$$;

-- Quem escreveu tira o seu; o mestre tira qualquer um.
create function public.remove_safety(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_row public.campaign_safety;
begin
  select * into v_row from public.campaign_safety where id = p_id;
  if v_row.id is null then return; end if;
  if v_row.author_id is distinct from v_user and not private.is_campaign_master(v_row.campaign_id, v_user) then
    raise exception 'Só quem escreveu (ou o mestre) tira.' using errcode = '42501';
  end if;
  delete from public.campaign_safety where id = p_id;
end;
$$;

-- Cartão X: sem coluna de quem tocou, de propósito.
create table public.x_card_taps (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index x_card_taps_campaign on public.x_card_taps (campaign_id, created_at desc);
alter table public.x_card_taps enable row level security;
create policy "cartão X: quem está na campanha vê" on public.x_card_taps for select to authenticated
  using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
revoke all on public.x_card_taps from anon, authenticated;
grant select on public.x_card_taps to authenticated;

-- Toca o cartão. Um aviso por vez: outro toque nos 15 s seguintes não repete o aviso.
create function public.tap_x_card(p_campaign uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.campaign_role(p_campaign, (select auth.uid())) is null then
    raise exception 'Só quem está na campanha toca o cartão X.' using errcode = '42501';
  end if;
  -- Um de cada vez (dois toques juntos viram um aviso só).
  perform pg_advisory_xact_lock(hashtextextended('x_card:' || p_campaign::text, 0));
  if exists (select 1 from public.x_card_taps where campaign_id = p_campaign and created_at > now() - interval '15 seconds') then
    return;
  end if;
  -- O histórico não serve para nada depois do aviso: guarda só o do dia.
  delete from public.x_card_taps where campaign_id = p_campaign and created_at < now() - interval '1 day';
  insert into public.x_card_taps (campaign_id) values (p_campaign);
end;
$$;

revoke execute on function public.safety_list(uuid), public.add_safety(uuid, text, text, boolean), public.remove_safety(uuid), public.tap_x_card(uuid) from public, anon;
grant execute on function public.safety_list(uuid), public.add_safety(uuid, text, text, boolean), public.remove_safety(uuid), public.tap_x_card(uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.x_card_taps;
  end if;
end;
$$;

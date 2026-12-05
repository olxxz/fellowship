-- Enquete de data da próxima sessão: o mestre propõe horários, cada um responde sim, talvez ou não em cada um,
-- e o mestre escolhe (vira a "próxima sessão" da campanha). Uma enquete aberta por campanha.

create table public.session_polls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  note text check (char_length(note) <= 140),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  -- O horário escolhido ao fechar (null: fechada sem escolher).
  chosen_at timestamptz
);
create unique index session_polls_one_open on public.session_polls (campaign_id) where closed_at is null;
create index session_polls_campaign on public.session_polls (campaign_id, created_at desc);

create table public.session_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.session_polls (id) on delete cascade,
  -- Repetido da enquete: deixa a leitura (RLS) e o tempo real filtrarem por campanha.
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  starts_at timestamptz not null,
  unique (poll_id, starts_at)
);

create table public.session_poll_votes (
  option_id uuid not null references public.session_poll_options (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null check (answer in ('sim', 'talvez', 'nao')),
  updated_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index session_poll_votes_campaign on public.session_poll_votes (campaign_id);

alter table public.session_polls enable row level security;
alter table public.session_poll_options enable row level security;
alter table public.session_poll_votes enable row level security;
create policy "enquete: quem está na campanha vê" on public.session_polls for select to authenticated
  using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
create policy "enquete: quem está na campanha vê" on public.session_poll_options for select to authenticated
  using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
create policy "enquete: quem está na campanha vê" on public.session_poll_votes for select to authenticated
  using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
revoke all on public.session_polls, public.session_poll_options, public.session_poll_votes from anon, authenticated;
grant select on public.session_polls, public.session_poll_options, public.session_poll_votes to authenticated;

-- Mestre: abre a enquete (fecha a anterior, se houver). De 1 a 8 horários, do agora até um ano.
create function public.create_session_poll(p_campaign uuid, p_options timestamptz[], p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_options timestamptz[];
  v_poll uuid;
begin
  if not private.is_campaign_master(p_campaign, v_user) then
    raise exception 'Só o mestre abre a enquete.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct o order by o), '{}') into v_options from unnest(coalesce(p_options, '{}')) o where o is not null;
  if cardinality(v_options) not between 1 and 8 then
    raise exception 'Proponha de 1 a 8 horários.' using errcode = '22023';
  end if;
  if v_options[1] < now() - interval '1 hour' or v_options[cardinality(v_options)] > now() + interval '1 year' then
    raise exception 'Os horários vão de agora até daqui a um ano.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 140 then
    raise exception 'O recado vai até 140 caracteres.' using errcode = '22023';
  end if;
  update public.session_polls set closed_at = now() where campaign_id = p_campaign and closed_at is null;
  insert into public.session_polls (campaign_id, created_by, note) values (p_campaign, v_user, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_poll;
  insert into public.session_poll_options (poll_id, campaign_id, starts_at) select v_poll, p_campaign, o from unnest(v_options) o;
  return v_poll;
end;
$$;

-- Quem está na campanha responde (null tira a resposta). Só com a enquete aberta.
create function public.vote_session_poll(p_option uuid, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_campaign uuid;
  v_closed timestamptz;
begin
  select o.campaign_id, p.closed_at into v_campaign, v_closed
  from public.session_poll_options o join public.session_polls p on p.id = o.poll_id where o.id = p_option;
  if v_campaign is null or private.campaign_role(v_campaign, v_user) is null then
    raise exception 'Só quem está na campanha responde.' using errcode = '42501';
  end if;
  if v_closed is not null then
    raise exception 'A enquete já fechou.' using errcode = '22023';
  end if;
  if p_answer is null then
    delete from public.session_poll_votes where option_id = p_option and user_id = v_user;
    return;
  end if;
  if p_answer not in ('sim', 'talvez', 'nao') then
    raise exception 'Responda sim, talvez ou não.' using errcode = '22023';
  end if;
  insert into public.session_poll_votes (option_id, campaign_id, user_id, answer) values (p_option, v_campaign, v_user, p_answer)
  on conflict (option_id, user_id) do update set answer = excluded.answer, updated_at = now();
end;
$$;

-- Mestre: fecha escolhendo um horário (vira a próxima sessão) ou sem escolher (p_option null).
create function public.close_session_poll(p_poll uuid, p_option uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_campaign uuid;
  v_at timestamptz;
begin
  select campaign_id into v_campaign from public.session_polls where id = p_poll and closed_at is null;
  if v_campaign is null then
    raise exception 'A enquete já fechou.' using errcode = '22023';
  end if;
  if not private.is_campaign_master(v_campaign, (select auth.uid())) then
    raise exception 'Só o mestre fecha a enquete.' using errcode = '42501';
  end if;
  if p_option is not null then
    select starts_at into v_at from public.session_poll_options where id = p_option and poll_id = p_poll;
    if v_at is null then
      raise exception 'Esse horário não é desta enquete.' using errcode = '22023';
    end if;
    update public.campaigns set next_session_at = v_at where id = v_campaign;
  end if;
  update public.session_polls set closed_at = now(), chosen_at = v_at where id = p_poll;
end;
$$;

revoke execute on function public.create_session_poll(uuid, timestamptz[], text), public.vote_session_poll(uuid, text), public.close_session_poll(uuid, uuid) from public, anon;
grant execute on function public.create_session_poll(uuid, timestamptz[], text), public.vote_session_poll(uuid, text), public.close_session_poll(uuid, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.session_polls, public.session_poll_options, public.session_poll_votes;
  end if;
end;
$$;

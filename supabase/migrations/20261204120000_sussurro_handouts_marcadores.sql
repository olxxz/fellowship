-- Sussurro (mensagem só para uma pessoa no canal), handouts (o mestre mostra uma imagem ou texto a quem
-- escolher) e marcadores na sessão (um toque marca o momento; com texto e tipo opcionais).

-- Sussurro: só o autor e quem recebe veem (nem o mestre vê o sussurro entre dois jogadores).
alter table public.messages add column whisper_to uuid references public.profiles (id) on delete set null;
grant insert (whisper_to) on public.messages to authenticated;
drop policy "mensagens: quem pode ver o canal" on public.messages;
create policy "mensagens: quem pode ver o canal" on public.messages
  for select to authenticated using (
    private.channel_permissions(channel_id, (select auth.uid())) & 1 <> 0
    and (visibility = 'todos' or author_id = (select auth.uid()) or private.is_channel_master(channel_id, (select auth.uid())))
    and (whisper_to is null or author_id = (select auth.uid()) or whisper_to = (select auth.uid()))
  );

-- Handouts -------------------------------------------------------------------------------------------------------
create table public.handouts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  body text not null default '' check (char_length(body) <= 4000),
  image_url text check (image_url is null or char_length(image_url) <= 1000),
  -- Para quem (null = todos da campanha).
  recipients uuid[],
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index handouts_campaign_idx on public.handouts (campaign_id, created_at desc);
alter table public.handouts enable row level security;
create policy "handouts: o mestre e quem recebe" on public.handouts for select to authenticated using (
  private.is_campaign_master(campaign_id, (select auth.uid()))
  or (private.campaign_role(campaign_id, (select auth.uid())) is not null and (recipients is null or (select auth.uid()) = any (recipients)))
);
revoke all on public.handouts from anon, authenticated;
grant select on public.handouts to authenticated;

create function public.share_handout(p_campaign uuid, p_title text, p_body text, p_image text, p_recipients uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master(p_campaign, 'Só o mestre mostra handouts.');
  insert into public.handouts (campaign_id, title, body, image_url, recipients, created_by)
  values (p_campaign, coalesce(nullif(left(btrim(coalesce(p_title, '')), 80), ''), 'Handout'), left(coalesce(p_body, ''), 4000), private.clean_url(p_image),
          case when p_recipients is null or cardinality(p_recipients) = 0 then null else p_recipients end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.delete_handout(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.handouts where id = p_id), 'Só o mestre apaga handouts.');
  delete from public.handouts where id = p_id;
end;
$$;

-- Marcadores ------------------------------------------------------------------------------------------------------
create table public.session_markers (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  session_id uuid not null references public.campaign_sessions (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  kind text not null default 'rapido' check (kind in ('rapido', 'inicio', 'fim', 'pausa', 'volta', 'combate', 'epico', 'piada', 'cortar', 'nota')),
  note text not null default '' check (char_length(note) <= 300),
  at timestamptz not null default now()
);
create index session_markers_session_idx on public.session_markers (session_id, at);
alter table public.session_markers enable row level security;
create policy "marcadores: quem joga vê" on public.session_markers for select to authenticated using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
revoke all on public.session_markers from anon, authenticated;
grant select on public.session_markers to authenticated;

-- Qualquer um da campanha marca (na sessão aberta). Início e fim "de verdade" só o mestre.
create function public.add_marker(p_campaign uuid, p_kind text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_session uuid;
  v_id uuid;
begin
  if private.campaign_role(p_campaign, v_user) is null then
    raise exception 'Você não está nesta campanha.' using errcode = '42501';
  end if;
  if p_kind in ('inicio', 'fim') and not private.is_campaign_master(p_campaign, v_user) then
    raise exception 'Só o mestre marca o início e o fim.' using errcode = '42501';
  end if;
  select id into v_session from public.campaign_sessions where campaign_id = p_campaign and ended_at is null;
  if v_session is null then
    raise exception 'Abra a sessão para marcar.' using errcode = '22023';
  end if;
  insert into public.session_markers (campaign_id, session_id, created_by, kind, note)
  values (p_campaign, v_session, v_user, case when p_kind in ('rapido', 'inicio', 'fim', 'pausa', 'volta', 'combate', 'epico', 'piada', 'cortar', 'nota') then p_kind else 'rapido' end, left(coalesce(p_note, ''), 300))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_marker(p_id uuid, p_kind text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.session_markers;
begin
  select * into v_m from public.session_markers where id = p_id;
  if v_m.id is null or (v_m.created_by is distinct from (select auth.uid()) and not private.is_campaign_master(v_m.campaign_id, (select auth.uid()))) then
    raise exception 'Você não pode editar este marcador.' using errcode = '42501';
  end if;
  update public.session_markers set kind = coalesce(p_kind, kind), note = left(coalesce(p_note, note), 300) where id = p_id;
end;
$$;

create function public.delete_marker(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_m public.session_markers;
begin
  select * into v_m from public.session_markers where id = p_id;
  if v_m.id is null or (v_m.created_by is distinct from (select auth.uid()) and not private.is_campaign_master(v_m.campaign_id, (select auth.uid()))) then
    raise exception 'Você não pode apagar este marcador.' using errcode = '42501';
  end if;
  delete from public.session_markers where id = p_id;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.handouts;
  end if;
end;
$$;

revoke execute on function public.share_handout(uuid, text, text, text, uuid[]), public.delete_handout(uuid),
  public.add_marker(uuid, text, text), public.update_marker(uuid, text, text), public.delete_marker(uuid) from public, anon;
grant execute on function public.share_handout(uuid, text, text, text, uuid[]), public.delete_handout(uuid),
  public.add_marker(uuid, text, text), public.update_marker(uuid, text, text), public.delete_marker(uuid) to authenticated;

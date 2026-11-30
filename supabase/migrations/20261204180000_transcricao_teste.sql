-- Transcrição de teste: cada pessoa transcreve a própria fala no navegador (reconhecimento de voz do Chrome/Edge,
-- sem custo) e as frases ficam na sessão, com quem falou e quando. Depois dá para trocar por um serviço melhor.

create table public.session_transcripts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  session_id uuid not null references public.campaign_sessions (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  text text not null check (char_length(text) between 1 and 2000),
  at timestamptz not null default now()
);
create index session_transcripts_session_idx on public.session_transcripts (session_id, at);
alter table public.session_transcripts enable row level security;
create policy "transcrição: quem joga vê" on public.session_transcripts for select to authenticated using (private.campaign_role(campaign_id, (select auth.uid())) is not null);
revoke all on public.session_transcripts from anon, authenticated;
grant select on public.session_transcripts to authenticated;

create function public.add_transcript_line(p_campaign uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_session uuid;
begin
  if private.campaign_role(p_campaign, v_user) is null then
    raise exception 'Você não está nesta campanha.' using errcode = '42501';
  end if;
  select id into v_session from public.campaign_sessions where campaign_id = p_campaign and ended_at is null;
  if v_session is null or btrim(coalesce(p_text, '')) = '' then
    return;
  end if;
  insert into public.session_transcripts (campaign_id, session_id, user_id, text) values (p_campaign, v_session, v_user, left(btrim(p_text), 2000));
end;
$$;

-- Corrigir uma frase (quem falou ou o mestre).
create function public.edit_transcript_line(p_id uuid, p_text text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.session_transcripts;
begin
  select * into v_t from public.session_transcripts where id = p_id;
  if v_t.id is null or (v_t.user_id is distinct from (select auth.uid()) and not private.is_campaign_master(v_t.campaign_id, (select auth.uid()))) then
    raise exception 'Você não pode editar esta frase.' using errcode = '42501';
  end if;
  if btrim(coalesce(p_text, '')) = '' then
    delete from public.session_transcripts where id = p_id;
  else
    update public.session_transcripts set text = left(btrim(p_text), 2000) where id = p_id;
  end if;
end;
$$;

revoke execute on function public.add_transcript_line(uuid, text), public.edit_transcript_line(uuid, text) from public, anon;
grant execute on function public.add_transcript_line(uuid, text), public.edit_transcript_line(uuid, text) to authenticated;

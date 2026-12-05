-- Pausa com cronômetro na Mesa: o mestre dá "10 minutos de intervalo" e todo mundo vê o tempo correr.
-- Guardar o fim (e não a duração) deixa todas as telas contarem igual, mesmo quem entra no meio.

alter table public.campaigns
  add column pausa_ate timestamptz,
  -- O motivo, opcional ("pizza chegou").
  add column pausa_nota text check (char_length(pausa_nota) <= 60);

-- Mestre: começa (ou muda) a pausa com p_minutes a partir de agora; null encerra.
create function public.set_pause(p_campaign uuid, p_minutes integer, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre pausa a Mesa.' using errcode = '42501';
  end if;
  if p_minutes is null then
    update public.campaigns set pausa_ate = null, pausa_nota = null where id = p_campaign;
    return;
  end if;
  if p_minutes not between 1 and 120 then
    raise exception 'A pausa vai de 1 a 120 minutos.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_note, '')) > 60 then
    raise exception 'O motivo da pausa vai até 60 caracteres.' using errcode = '22023';
  end if;
  update public.campaigns
  set pausa_ate = now() + make_interval(mins => p_minutes), pausa_nota = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_campaign;
end;
$$;

-- Encerrar a sessão encerra a pausa.
create or replace function public.end_session(p_campaign uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre encerra a sessão.' using errcode = '42501';
  end if;
  update public.campaign_sessions set ended_at = now() where campaign_id = p_campaign and ended_at is null;
  update public.campaigns set pausa_ate = null, pausa_nota = null where id = p_campaign;
end;
$$;

revoke execute on function public.set_pause(uuid, integer, text) from public, anon;
grant execute on function public.set_pause(uuid, integer, text) to authenticated;

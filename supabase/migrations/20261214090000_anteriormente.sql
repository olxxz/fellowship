-- "Anteriormente em…": o resumo que abre a sessão. O mestre escreve ao abrir (ou depois, com a sessão aberta) e
-- todos veem um card na Mesa ao entrar. Fica guardado na sessão (a lista de sessões mostra).

alter table public.campaign_sessions
  add column recap text check (char_length(recap) <= 2000);

-- Mestre: o resumo da sessão aberta (vazio apaga).
create function public.set_session_recap(p_campaign uuid, p_recap text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_recap text := nullif(btrim(coalesce(p_recap, '')), '');
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre escreve o "Anteriormente em…".' using errcode = '42501';
  end if;
  if char_length(coalesce(v_recap, '')) > 2000 then
    raise exception 'O resumo vai até 2000 caracteres.' using errcode = '22023';
  end if;
  update public.campaign_sessions set recap = v_recap where campaign_id = p_campaign and ended_at is null;
  if not found then
    raise exception 'Abra a sessão primeiro.' using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.set_session_recap(uuid, text) from public, anon;
grant execute on function public.set_session_recap(uuid, text) to authenticated;

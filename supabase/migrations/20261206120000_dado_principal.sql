-- Dado principal da campanha: nem toda mesa joga com d20. O crítico (maior número e 1 natural), a rolagem rápida
-- e a iniciativa usam o dado escolhido.
alter table public.campaigns add column default_die integer not null default 20 check (default_die in (4, 6, 8, 10, 12, 20, 100));

create function public.set_campaign_die(p_campaign uuid, p_die integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre muda o dado da campanha.' using errcode = '42501';
  end if;
  if p_die not in (4, 6, 8, 10, 12, 20, 100) then
    raise exception 'Dado inválido.' using errcode = '22023';
  end if;
  update public.campaigns set default_die = p_die where id = p_campaign;
end;
$$;

revoke execute on function public.set_campaign_die(uuid, integer) from public, anon;
grant execute on function public.set_campaign_die(uuid, integer) to authenticated;

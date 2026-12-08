-- Clima da cena na Mesa 1.0 (o Palco): chuva, neve, brasas subindo ou névoa por cima do que está no palco (o mapa
-- ou a imagem da cena). É da campanha, não da cena do mapa: o mestre troca de mapa e o tempo lá fora continua.
-- Fica numa coluna da campanha para quem entra no meio já ver; a troca chega a todos pelo tempo real de campaigns.

alter table public.campaigns
  add column scene_weather text not null default 'nenhum'
    check (scene_weather in ('nenhum', 'chuva', 'neve', 'brasas', 'nevoa'));

-- Mestre: muda o clima. Qualquer outro valor é recusado (a lista é a mesma do check acima).
create function public.set_scene_weather(p_campaign uuid, p_weather text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre muda o clima da cena.' using errcode = '42501';
  end if;
  if p_weather is null or p_weather not in ('nenhum', 'chuva', 'neve', 'brasas', 'nevoa') then
    raise exception 'Clima inválido.' using errcode = '22023';
  end if;
  update public.campaigns set scene_weather = p_weather where id = p_campaign;
end;
$$;

revoke execute on function public.set_scene_weather(uuid, text) from public, anon;
grant execute on function public.set_scene_weather(uuid, text) to authenticated;

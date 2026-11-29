-- Borda das fichas: na cor escolhida (null), sem borda ('none') ou igual ao fundo ('fill').
alter table public.map_tokens add column border text check (border is null or border in ('none', 'fill'));
alter table public.token_presets add column border text check (border is null or border in ('none', 'fill'));

drop function public.style_map_token(uuid, text, text, boolean);
create function public.style_map_token(p_token uuid, p_fill text, p_icon_color text, p_icon_fill boolean, p_border text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre edita fichas do mapa.');
  update public.map_tokens set
    fill = case when p_fill = 'none' then 'none' when lower(coalesce(p_fill, '')) ~ '^#[0-9a-f]{6}$' then lower(p_fill) else null end,
    icon_color = case when lower(coalesce(p_icon_color, '')) ~ '^#[0-9a-f]{6}$' then lower(p_icon_color) else null end,
    icon_fill = coalesce(p_icon_fill, false),
    border = case when p_border in ('none', 'fill') then p_border else null end,
    updated_at = now()
  where id = p_token;
end;
$$;

create or replace function public.save_token_preset(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.require_master((select campaign_id from public.map_tokens where id = p_token), 'Só o mestre salva fichas na biblioteca.');
  insert into public.token_presets (campaign_id, label, kind, color, image_url, size, notes, hp_max, icon, fill, icon_color, icon_fill, border)
  select t.campaign_id, t.label, t.kind, t.color, t.image_url, t.size, coalesce(n.notes, ''), n.hp_max, t.icon, t.fill, t.icon_color, t.icon_fill, t.border
  from public.map_tokens t left join public.map_token_notes n on n.token_id = t.id
  where t.id = p_token
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.style_map_token(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.style_map_token(uuid, text, text, boolean, text) to authenticated;

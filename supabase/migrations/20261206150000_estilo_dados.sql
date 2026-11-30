-- Estilo de dados na conta: quem está na mesa vê os dados de cada pessoa no estilo dela.
-- profiles.dice_style é o estilo geral; campaign_members.dice_style, o de uma campanha (sobrepõe o geral só nela).
alter table public.profiles add column dice_style jsonb check (dice_style is null or (jsonb_typeof(dice_style) = 'object' and pg_column_size(dice_style) < 400000));
alter table public.campaign_members add column dice_style jsonb check (dice_style is null or (jsonb_typeof(dice_style) = 'object' and pg_column_size(dice_style) < 400000));

create function public.set_my_dice_style(p_style jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Entre na conta para guardar o estilo.' using errcode = '42501';
  end if;
  update public.profiles set dice_style = p_style where id = (select auth.uid());
end;
$$;

create function public.set_my_campaign_dice_style(p_campaign uuid, p_style jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.campaign_members set dice_style = p_style where campaign_id = p_campaign and user_id = (select auth.uid());
  if not found then
    raise exception 'Você não está nesta campanha.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.set_my_dice_style(jsonb), public.set_my_campaign_dice_style(uuid, jsonb) from public, anon;
grant execute on function public.set_my_dice_style(jsonb), public.set_my_campaign_dice_style(uuid, jsonb) to authenticated;

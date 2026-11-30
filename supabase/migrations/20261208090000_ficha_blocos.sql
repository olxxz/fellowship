-- Ficha em blocos: um terceiro "sistema", montado pelo mestre (ou por qualquer pessoa, num modelo dela) a partir de
-- blocos (recursos, atributos, listas com rolagem, campos, inventário, corpo, notas, assets). Vale para sistemas
-- autorais ou que o app ainda não tem.
alter table public.campaigns drop constraint if exists campaigns_system_check;
alter table public.campaigns add constraint campaigns_system_check check (system in ('homebrew', 'dnd2024', 'blocos'));
alter table public.characters drop constraint if exists characters_template_check;
alter table public.characters add constraint characters_template_check check (template in ('homebrew', 'dnd2024', 'blocos'));
alter table public.sheet_templates drop constraint if exists sheet_templates_base_check;
alter table public.sheet_templates add constraint sheet_templates_base_check check (base in ('homebrew', 'dnd2024', 'blocos'));

-- Automação da ficha, por campanha: ligada, fórmulas calculam, itens somam bônus e armas rolam o dano sozinhas;
-- desligada (anotação livre), os mesmos campos sem cálculo nenhum.
alter table public.campaigns add column sheet_automation boolean not null default true;

create function public.set_campaign_automation(p_campaign uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre muda a automação da ficha.' using errcode = '42501';
  end if;
  update public.campaigns set sheet_automation = coalesce(p_on, true) where id = p_campaign;
end;
$$;
revoke execute on function public.set_campaign_automation(uuid, boolean) from public, anon;
grant execute on function public.set_campaign_automation(uuid, boolean) to authenticated;

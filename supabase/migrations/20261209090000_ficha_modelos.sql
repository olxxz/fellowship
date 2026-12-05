-- Ficha em árvore como sistema de verdade: "blocos" passa a valer ao criar a campanha, ao editá-la e ao escolher a
-- ficha sem modelo próprio (o ponto de partida "Simples"). Antes só homebrew e D&D passavam nessas funções.

create or replace function public.create_campaign(p_space uuid, p_name text, p_description text default null, p_color text default '#d4a24c', p_system text default 'homebrew')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null or private.space_permissions(p_space, v_user) & 64 = 0 then
    raise exception 'Você não pode criar campanhas neste Cenário.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'O nome da campanha vai de 1 a 60 caracteres.' using errcode = '22023';
  end if;
  if lower(coalesce(p_color, '')) !~ '^#[0-9a-f]{6}$' then
    raise exception 'Cor inválida.' using errcode = '22023';
  end if;
  if p_system not in ('homebrew', 'dnd2024', 'blocos') then
    raise exception 'Sistema inválido.' using errcode = '22023';
  end if;
  insert into public.campaigns (space_id, name, description, color, system, created_by, position)
  values (p_space, btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''), lower(p_color), p_system, v_user,
    coalesce((select max(position) + 1 from public.campaigns where space_id = p_space), 0))
  returning id into v_id;
  insert into public.campaign_members (campaign_id, user_id, role) values (v_id, v_user, 'mestre');
  insert into public.channels (space_id, campaign_id, kind, name, topic, position) values
    (p_space, v_id, 'texto', 'mesa', 'Jogo, rolagens e cena atual.', 0),
    (p_space, v_id, 'texto', 'fora-de-jogo', 'Conversa fora do personagem.', 1),
    (p_space, v_id, 'voz', 'Voz da mesa', null, 2);
  return v_id;
end;
$$;

create or replace function public.update_campaign(p_campaign uuid, p_name text, p_description text, p_color text, p_system text, p_open boolean, p_banner_url text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_campaign_master(p_campaign, (select auth.uid())) then
    raise exception 'Só o mestre muda a campanha.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'O nome da campanha vai de 1 a 60 caracteres.' using errcode = '22023';
  end if;
  update public.campaigns set
    name = btrim(p_name),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    color = case when lower(coalesce(p_color, '')) ~ '^#[0-9a-f]{6}$' then lower(p_color) else color end,
    -- Com modelo próprio, o sistema segue o modelo (muda só por set_campaign_template).
    system = case when template_id is null and p_system in ('homebrew', 'dnd2024', 'blocos') then p_system else system end,
    open_to_join = coalesce(p_open, open_to_join),
    banner_url = nullif(btrim(coalesce(p_banner_url, '')), '')
  where id = p_campaign;
end;
$$;

create or replace function public.set_campaign_template(p_campaign uuid, p_system text, p_template uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_base text;
  v_owner uuid;
begin
  if not private.is_campaign_master(p_campaign, v_user) then
    raise exception 'Só o mestre escolhe a ficha da campanha.' using errcode = '42501';
  end if;
  if p_template is null then
    if p_system not in ('homebrew', 'dnd2024', 'blocos') then
      raise exception 'Sistema inválido.' using errcode = '22023';
    end if;
    update public.campaigns set system = p_system, template_id = null where id = p_campaign;
    return;
  end if;
  select base, owner_id into v_base, v_owner from public.sheet_templates where id = p_template;
  if v_base is null or (v_owner <> v_user and not exists (select 1 from public.campaigns where id = p_campaign and template_id = p_template)) then
    raise exception 'Modelo não encontrado.' using errcode = '22023';
  end if;
  update public.campaigns set system = v_base, template_id = p_template where id = p_campaign;
end;
$$;

-- Mapas pintados no editor (Forja) viram peças do compêndio: tipo "mapa". A imagem (o PNG exportado) vai no
-- image_url da entrada; as paredes, portas e luzes, prontas para a Mesa, em data (data.walls, data.lights, em
-- quadrados, e data.cols, data.rows); e o arquivo do editor (o mapa inteiro, para abrir e continuar pintando) num
-- anexo privado em anexos/m/<cenário>/… (data.source). Quem cuida do compêndio do Cenário lê e grava esses arquivos.

alter table public.compendium_entries drop constraint compendium_entries_kind_check;
alter table public.compendium_entries add constraint compendium_entries_kind_check
  check (kind in ('personagem', 'criatura', 'item', 'arma', 'armadura', 'magia', 'habilidade', 'pericia', 'vantagem', 'local', 'faccao', 'grupo', 'nota', 'documento', 'mapa'));

-- Anexos: além de canal (c/…) e conversa (d/…), os arquivos dos mapas pintados (m/<cenário>/…).
create or replace function private.can_read_attachment(p_name text, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
begin
  if v_parts[1] = 'c' then
    return private.channel_permissions(v_parts[2]::uuid, p_user) & 1 <> 0;
  elsif v_parts[1] = 'd' then
    return p_user::text = any (string_to_array(v_parts[2], '_'));
  elsif v_parts[1] = 'm' then
    return private.can_manage_compendium(v_parts[2]::uuid, p_user);
  end if;
  return false;
exception when others then
  return false;
end;
$$;

create or replace function private.can_write_attachment(p_name text, p_user uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_pair text[];
begin
  if v_parts[1] = 'c' then
    return private.channel_permissions(v_parts[2]::uuid, p_user) & 2 <> 0;
  elsif v_parts[1] = 'd' then
    v_pair := string_to_array(v_parts[2], '_');
    return array_length(v_pair, 1) = 2 and p_user::text = any (v_pair) and v_pair[1] < v_pair[2]
      and private.are_friends(v_pair[1]::uuid, v_pair[2]::uuid);
  elsif v_parts[1] = 'm' then
    return private.can_manage_compendium(v_parts[2]::uuid, p_user);
  end if;
  return false;
exception when others then
  return false;
end;
$$;

-- ||Spoiler|| no chat: os avisos no celular não podem estragar a surpresa.
-- A regra é a mesma do app (packages/core/src/spoiler.ts): o que fica entre || e || vira [spoiler],
-- desde que tenha texto de verdade dentro; || sem fechar fica como está.

create function private.hide_spoilers(p_text text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_out text := '';
  v_rest text := coalesce(p_text, '');
  v_open integer;
  v_close integer;
  v_inner text;
begin
  loop
    v_open := position('||' in v_rest);
    exit when v_open = 0;
    -- Pelo menos um caractere dentro (como o [\s\S]+? do app): procura o fechamento depois dele.
    v_close := position('||' in substr(v_rest, v_open + 3));
    exit when v_close = 0;
    v_inner := substr(v_rest, v_open + 2, v_close);
    v_out := v_out || left(v_rest, v_open - 1)
      || case when btrim(v_inner, E' \t\n\r\f\u00a0') = '' then '||' || v_inner || '||' else '[spoiler]' end;
    v_rest := substr(v_rest, v_open + v_close + 4);
  end loop;
  return v_out || v_rest;
end;
$$;

revoke execute on function private.hide_spoilers(text) from public, anon;

create or replace function public.push_targets(p_kind text, p_message uuid)
returns table (user_id uuid, endpoint text, p256dh text, auth text, title text, body text, url text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_author uuid;
  v_name text;
  v_content text;
  v_kind text;
  v_channel uuid;
  v_space uuid;
  v_channel_name text;
  v_space_name text;
  v_a uuid;
  v_b uuid;
  v_mentions uuid[];
  v_username text;
begin
  if p_kind = 'dm' then
    select d.author_id, d.content, d.kind, d.user_a, d.user_b into v_author, v_content, v_kind, v_a, v_b
    from public.direct_messages d where d.id = p_message;
    if v_author is null then return; end if;
    select display_name, username into v_name, v_username from public.profiles where id = v_author;
    return query
      select s.user_id, s.endpoint, s.p256dh, s.auth, v_name,
        case when v_kind = 'figurinha' then 'Mandou uma figurinha' when v_content = '' then 'Mandou um anexo' else left(private.hide_spoilers(v_content), 140) end,
        '/mensagens/' || v_username
      from public.push_subscriptions s
      where s.user_id = case when v_author = v_a then v_b else v_a end;
  else
    select m.author_id, m.content, m.kind, m.channel_id, m.space_id, m.mentions into v_author, v_content, v_kind, v_channel, v_space, v_mentions
    from public.messages m where m.id = p_message;
    if v_author is null then return; end if;
    select display_name into v_name from public.profiles where id = v_author;
    select name into v_channel_name from public.channels where id = v_channel;
    select name into v_space_name from public.spaces where id = v_space;
    return query
      select s.user_id, s.endpoint, s.p256dh, s.auth, v_name || ' em #' || v_channel_name || ' · ' || v_space_name,
        case when v_kind = 'figurinha' then 'Mandou uma figurinha' when v_content = '' then 'Mandou um anexo' else left(private.hide_spoilers(v_content), 140) end,
        '/c/' || v_space || '/' || v_channel
      from public.push_subscriptions s
      left join public.space_notifications n on n.user_id = s.user_id and n.space_id = v_space
      where s.user_id <> v_author
        and private.can_see_message(p_message, s.user_id)
        and (coalesce(n.level, 'mencoes') = 'todas' or (s.user_id = any (v_mentions) and coalesce(n.level, 'mencoes') <> 'nada'));
  end if;
end;
$$;


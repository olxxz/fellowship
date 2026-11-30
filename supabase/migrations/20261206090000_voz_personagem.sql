-- Notas de voz das fichas: o bucket dos Cenários também aceita áudio curto (gravado no navegador).
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    return;
  end if;
  update storage.buckets
    set allowed_mime_types = array['image/webp', 'image/gif', 'image/png', 'image/jpeg', 'audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac']
    where id = 'cenarios';
end;
$$;

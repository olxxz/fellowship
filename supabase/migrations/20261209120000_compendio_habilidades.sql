-- Compêndio: habilidades (talentos, poderes), perícias e vantagens/desvantagens. Entram nas listas da ficha
-- que o mestre ligar a esses tipos (a lista "Habilidades" puxa do compêndio).
alter table public.compendium_entries drop constraint if exists compendium_entries_kind_check;
alter table public.compendium_entries
  add constraint compendium_entries_kind_check check (kind in ('personagem', 'criatura', 'item', 'arma', 'armadura', 'magia', 'habilidade', 'pericia', 'vantagem', 'local', 'faccao', 'nota', 'documento'));

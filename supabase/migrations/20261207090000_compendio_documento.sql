-- Compêndio: tipo "documento" (carta, mapa do tesouro, pergaminho): ícone pequeno na lista e uma versão grande
-- (a imagem e o texto) que abre para ler e que o mestre manda como handout.
alter table public.compendium_entries drop constraint if exists compendium_entries_kind_check;
alter table public.compendium_entries
  add constraint compendium_entries_kind_check check (kind in ('personagem', 'criatura', 'item', 'arma', 'armadura', 'magia', 'local', 'faccao', 'nota', 'documento'));

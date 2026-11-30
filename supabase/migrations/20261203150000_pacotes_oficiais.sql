-- Pacotes oficiais (sem dono, públicos): armas clássicas, medieval e futurista. Só leitura; dá para duplicar
-- para a sua conta e editar, ou importar direto para o compêndio de um Cenário.

do $$
declare v_pack uuid;
begin
  insert into public.packs (owner_id, name, description, icon, color, is_public, entry_seq) values (null, 'Armas clássicas', 'Armas brancas e de disparo de qualquer mesa de fantasia, com dano e alcance.', 'sword', '#b0413e', true, 12) returning id into v_pack;
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 1, 'arma', 'Adaga', 'Leve, fácil de esconder; pode ser arremessada.', 'dagger', '#b0413e', '{"dano": "1d4", "tipoDano": "perfurante", "alcance": "corpo a corpo / 6 m", "peso": "0,5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 2, 'arma', 'Espada curta', 'Rápida e versátil.', 'sword', '#b0413e', '{"dano": "1d6", "tipoDano": "perfurante", "alcance": "corpo a corpo", "peso": "1 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 3, 'arma', 'Espada longa', 'A arma clássica do cavaleiro.', 'sword', '#b0413e', '{"dano": "1d8", "tipoDano": "cortante", "alcance": "corpo a corpo", "peso": "1,5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 4, 'arma', 'Machado de batalha', 'Pesado e brutal.', 'sword', '#b0413e', '{"dano": "1d8", "tipoDano": "cortante", "alcance": "corpo a corpo", "peso": "2 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 5, 'arma', 'Martelo de guerra', 'Esmaga armaduras.', 'sword', '#b0413e', '{"dano": "1d10", "tipoDano": "contundente", "alcance": "corpo a corpo", "peso": "3 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 6, 'arma', 'Lança', 'Mantém o inimigo à distância; pode ser arremessada.', 'sword', '#b0413e', '{"dano": "1d6", "tipoDano": "perfurante", "alcance": "corpo a corpo / 6 m", "peso": "1,5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 7, 'arma', 'Arco curto', 'Leve, bom para caçar.', 'bow', '#b0413e', '{"dano": "1d6", "tipoDano": "perfurante", "alcance": "24 m", "peso": "1 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 8, 'arma', 'Arco longo', 'Longo alcance, exige força.', 'bow', '#b0413e', '{"dano": "1d8", "tipoDano": "perfurante", "alcance": "45 m", "peso": "1 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 9, 'arma', 'Besta leve', 'Fácil de usar, lenta de recarregar.', 'bow', '#b0413e', '{"dano": "1d8", "tipoDano": "perfurante", "alcance": "24 m", "peso": "2,5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 10, 'arma', 'Cajado', 'Apoio de caminhada e de magia.', 'sparkle', '#b0413e', '{"dano": "1d6", "tipoDano": "contundente", "alcance": "corpo a corpo", "peso": "2 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 11, 'item', 'Brinco de fogo', 'Ao acertar, a arma pode incendiar o alvo.', 'flame', '#b0413e', '{"raridade": "rara", "efeitos": [{"tipo": "gatilho", "nome": "Queimadura", "quando": "acerto", "chance": 50, "formula": "1d4 fogo", "duracao": "1d4 rodadas"}]}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 12, 'item', 'Anel da força', 'Um aro de ferro gelado.', 'crown', '#b0413e', '{"raridade": "incomum", "efeitos": [{"tipo": "bonus", "alvo": "Força", "valor": 2, "quando": "equipado"}]}'::jsonb, true);
end;
$$;

do $$
declare v_pack uuid;
begin
  insert into public.packs (owner_id, name, description, icon, color, is_public, entry_seq) values (null, 'Medieval', 'Uma vila, uma estrada e uma floresta: gente, criaturas, itens e lugares para improvisar.', 'flag', '#7a5a2e', true, 14) returning id into v_pack;
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 1, 'personagem', 'Taberneira Marta', 'Sabe de tudo que acontece na vila.', 'woman', '#7a5a2e', '{"papel": "taberneira", "vida": "8"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 2, 'personagem', 'Guarda da ponte', 'Cobra pedágio e faz perguntas demais.', 'shield', '#7a5a2e', '{"papel": "guarda", "vida": "11"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 3, 'personagem', 'Ferreiro Osvaldo', 'Conserta, vende e aposta.', 'person', '#7a5a2e', '{"papel": "ferreiro", "vida": "12"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 4, 'criatura', 'Lobo cinzento', 'Caça em matilha nas noites de névoa.', 'claw', '#7a5a2e', '{"vida": "11", "defesa": "13", "ataque": "Mordida +4, 2d4+2", "deslocamento": "12 m"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 5, 'criatura', 'Bandido da estrada', 'Pede a bolsa ou a vida.', 'dagger', '#7a5a2e', '{"vida": "11", "defesa": "12", "ataque": "Cimitarra +3, 1d6+1"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 6, 'criatura', 'Esqueleto', 'Ossos que não descansam.', 'skull', '#7a5a2e', '{"vida": "13", "defesa": "13", "ataque": "Espada curta +4, 1d6+2"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 7, 'criatura', 'Aranha gigante', 'Teia grossa entre as árvores.', 'spider', '#7a5a2e', '{"vida": "26", "defesa": "14", "ataque": "Mordida +5, 1d8+3 e veneno"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 8, 'item', 'Poção de cura', 'Vermelha, gosto de ferro.', 'potion', '#7a5a2e', '{"valor": "50 po", "efeitos": [{"tipo": "gatilho", "nome": "Cura", "quando": "turno", "chance": 100, "formula": "2d4+2 vida"}]}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 9, 'item', 'Tocha', 'Ilumina 6 m por 1 hora.', 'flame', '#7a5a2e', '{"valor": "1 pc", "peso": "0,5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 10, 'item', 'Corda (15 m)', 'Cânhamo trançado.', 'box', '#7a5a2e', '{"valor": "1 po", "peso": "5 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 11, 'armadura', 'Cota de malha', 'Anéis de ferro entrelaçados.', 'shield', '#7a5a2e', '{"defesa": "+3", "peso": "10 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 12, 'local', 'Taverna do Corvo', 'Fumaça, música e boatos.', 'flag', '#7a5a2e', '{}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 13, 'local', 'Ponte velha', 'Range com o vento; o guarda está sempre lá.', 'mountain', '#7a5a2e', '{}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 14, 'local', 'Floresta escura', 'Onde a estrada some.', 'tree', '#7a5a2e', '{}'::jsonb, true);
end;
$$;

do $$
declare v_pack uuid;
begin
  insert into public.packs (owner_id, name, description, icon, color, is_public, entry_seq) values (null, 'Futurista', 'Cidade neon, corporações e máquinas: para campanhas de ficção científica e cyberpunk.', 'sparkle', '#2d8fd4', true, 14) returning id into v_pack;
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 1, 'arma', 'Pistola laser', 'Disparo de energia, sem recuo.', 'sparkle', '#2d8fd4', '{"dano": "2d6", "tipoDano": "energia", "alcance": "30 m", "peso": "1 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 2, 'arma', 'Rifle de plasma', 'Derrete blindagem leve.', 'sparkle', '#2d8fd4', '{"dano": "3d6", "tipoDano": "plasma", "alcance": "60 m", "peso": "4 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 3, 'arma', 'Lâmina monomolecular', 'Corta quase tudo.', 'sword', '#2d8fd4', '{"dano": "1d10", "tipoDano": "cortante", "alcance": "corpo a corpo", "peso": "1 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 4, 'arma', 'Granada de pulso', 'Desliga eletrônicos num raio de 6 m.', 'bell', '#2d8fd4', '{"dano": "2d6", "tipoDano": "elétrico", "alcance": "arremesso 18 m"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 5, 'armadura', 'Colete balístico', 'Leve, para o dia a dia.', 'shield', '#2d8fd4', '{"defesa": "+2", "peso": "3 kg"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 6, 'item', 'Implante neural', 'Reflexos acelerados.', 'sparkle', '#2d8fd4', '{"raridade": "rara", "efeitos": [{"tipo": "bonus", "alvo": "Destreza", "valor": 2, "quando": "sempre"}]}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 7, 'item', 'Kit médico', 'Estabiliza ferimentos.', 'potion', '#2d8fd4', '{"valor": "200 cr", "efeitos": [{"tipo": "gatilho", "nome": "Cura", "quando": "turno", "chance": 100, "formula": "1d8+2 vida"}]}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 8, 'item', 'Cartão de acesso', 'Abre portas de nível 2.', 'key', '#2d8fd4', '{"valor": "—"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 9, 'criatura', 'Drone de segurança', 'Patrulha e dá o alarme.', 'eye', '#2d8fd4', '{"vida": "15", "defesa": "14", "ataque": "Taser +4, 1d6 elétrico"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 10, 'criatura', 'Androide de combate', 'Programado para não parar.', 'skull', '#2d8fd4', '{"vida": "45", "defesa": "16", "ataque": "Punhos +6, 2d6+4"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 11, 'personagem', 'Hacker Nix', 'Vende informação para quem pagar mais.', 'face', '#2d8fd4', '{"papel": "hacker", "vida": "9"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 12, 'personagem', 'Executiva Kade', 'Fala baixo e decide quem some.', 'crown', '#2d8fd4', '{"papel": "corporação", "vida": "10"}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 13, 'local', 'Mercado da Rua 9', 'Peças, comida e contrabando sob neon.', 'flag', '#2d8fd4', '{}'::jsonb, true);
  insert into public.compendium_entries (pack_id, number, kind, name, summary, icon, color, data, revealed) values (v_pack, 14, 'local', 'Torre Arcádia', 'Sede da corporação, 120 andares.', 'mountain', '#2d8fd4', '{}'::jsonb, true);
end;
$$;

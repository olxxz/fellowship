import type { IconName } from "@fellowship/ui";

/** Símbolos para o ícone de um Cenário (no lugar das iniciais). Básicos, para não confundir com os ícones do app. */
export const SPACE_SYMBOLS: Array<[IconName, string]> = [
  ["heart", "Coração"],
  ["star", "Estrela"],
  ["sword", "Espada"],
  ["shield", "Escudo"],
  ["bow", "Arco"],
  ["crown", "Coroa"],
  ["skull", "Caveira"],
  ["flame", "Chama"],
  ["tree", "Árvore"],
  ["mountain", "Montanha"],
  ["anchor", "Âncora"],
  ["compass", "Bússola"],
  ["moon", "Lua"],
  ["sun", "Sol"],
  ["sparkle", "Magia"],
  ["key", "Chave"],
  ["potion", "Poção"],
  ["claw", "Garra"],
];

/** Símbolos para fichas e objetos sem imagem, em grupos (o seletor abre num painel). */
export const TOKEN_SYMBOL_GROUPS: Array<{ name: string; items: Array<[IconName, string]> }> = [
  { name: "Pessoas", items: [["person", "Homem"], ["woman", "Mulher"], ["face", "Rosto"], ["users", "Grupo"], ["crown", "Nobre, chefe"]] },
  { name: "Combate", items: [["sword", "Guerreiro"], ["bow", "Arqueiro"], ["dagger", "Ladino"], ["shield", "Guarda"], ["sparkle", "Mago"]] },
  { name: "Criaturas", items: [["claw", "Fera"], ["skull", "Morto-vivo"], ["ghost", "Fantasma"], ["spider", "Aranha"]] },
  { name: "Objetos", items: [["box", "Baú, caixa"], ["doorOpen", "Porta"], ["flame", "Fogo"], ["tree", "Árvore"], ["key", "Chave"], ["potion", "Poção"], ["coins", "Tesouro"], ["lock", "Tranca, armadilha"], ["anchor", "Âncora"], ["mountain", "Rocha"]] },
  { name: "Marcadores", items: [["flag", "Bandeira"], ["star", "Estrela"], ["heart", "Coração"], ["eye", "Olho"], ["bell", "Alerta"], ["compass", "Direção"]] },
];

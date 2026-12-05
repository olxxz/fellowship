// Ficha em árvore (versão 3). O MODELO é uma árvore: abas no topo, grupos que contêm qualquer coisa (inclusive
// outros grupos), repetidores (um molde que o jogador repete: habilidades, magias, ataques) e elementos (texto,
// número, fórmula, recurso, trilha…). A FICHA de um personagem guarda só os valores, pelo id de cada nó.
//
// É o formato de todos os sistemas: D&D e o homebrew do grupo são modelos como qualquer outro, e um sistema autoral
// (ou um que o app não traz) se monta do zero, sem usar nada pronto. Mudanças aqui precisam continuar lendo fichas
// salvas: campos novos são opcionais, e nada é renomeado sem conversão (ver normalize.ts).
import type { BodySlot } from "../equipment";
import type { InventoryItem } from "../inventory";
import type { NoteBlock } from "../notes";

// ─────────────────────────────── Aparência de recursos, trilhas e contadores ───────────────────────────────

/** Ícone da biblioteca (nome) ou imagem enviada (url), usada como molde e pintada na cor do elemento. */
export type IconRef = { nome: string } | { url: string };

export type Appearance =
  /** Barra reta, como hoje. */
  | { tipo: "barra" }
  /** Um ícone por ponto (corações, balas, chamas). `porIcone`: quanto vale cada ícone (vida 120 com 10 por ícone). */
  | { tipo: "icones"; icone: IconRef; porIcone?: number }
  /** Um ícone só, que enche de baixo para cima (um coração, um passarinho). */
  | { tipo: "enche"; icone: IconRef }
  /** Só o número. */
  | { tipo: "numero" };

// ─────────────────────────────── Regras ───────────────────────────────

/**
 * Transbordo: ao chegar no máximo, o valor volta a zero (com a sobra, se houver) e soma `passo` em outra variável.
 * Ex.: XP com máximo {nivel} * 100 sobe o Nível em 1; se sobrar o bastante, sobe de novo. `desce`: ao ficar abaixo
 * de zero, tira o passo da outra variável e devolve o máximo (perder XP desce de nível).
 */
export interface Overflow {
  /** Chave (key) da variável que recebe o passo. */
  alvo: string;
  passo: number;
  /** Guarda o que passou do máximo (padrão: sim). */
  sobra?: boolean;
  desce?: boolean;
}

/** Faixa com nome para o resultado de uma rolagem (PbtA: até 6 falha, 7–9 "sim, mas", 10+ sucesso). */
export interface RollBand {
  /** Limites inclusivos; vazio = sem limite daquele lado. Podem ser fórmulas ("{valor}", "floor({valor} / 2)"). */
  de?: string;
  ate?: string;
  nome: string;
  cor?: string;
}

// ─────────────────────────────── Nós ───────────────────────────────

interface NodeBase {
  id: string;
  /** Nome que aparece na ficha. */
  label: string;
  /** Mostrar só quando a condição for verdadeira ({classe} = "Mago"). Vazio: sempre. */
  visivelSe?: string;
  /** Só o mestre muda (o jogador vê). */
  soMestre?: boolean;
  /** Quantas colunas ocupa dentro do grupo (1 a 4; padrão 1). */
  largura?: number;
  /** Explicação curta para quem preenche. */
  dica?: string;
}

/** Elemento com valor: tem uma chave (o nome da variável nas fórmulas, {chave}). */
interface ValueBase extends NodeBase {
  key: string;
}

export type ElementNode =
  | (ValueBase & { tipo: "texto"; varias?: boolean; placeholder?: string })
  | (ValueBase & { tipo: "numero"; padrao?: number; min?: string; max?: string; regra?: Overflow })
  | (ValueBase & { tipo: "formula"; formula: string })
  | (ValueBase & { tipo: "opcoes"; opcoes: string[] })
  | (ValueBase & { tipo: "marcador" })
  | (ValueBase & { tipo: "rolagem"; formula: string; faixas?: RollBand[] })
  /** Atual e máximo (vida, mana). Máximo vazio: cada ficha escreve o seu (número ou fórmula). */
  | (ValueBase & { tipo: "recurso"; max?: string; cor: string; aparencia: Appearance; regra?: Overflow })
  /** N marcas (estresse, testes de morte, cargas). */
  | (ValueBase & { tipo: "trilha"; max: string; cor: string; aparencia: Appearance })
  /** Botões de + e − (munição, inspiração). */
  | (ValueBase & { tipo: "contador"; min?: string; max?: string; cor: string; aparencia: Appearance; regra?: Overflow })
  /** Círculo dividido em segmentos (Blades in the Dark). */
  | (ValueBase & { tipo: "relogio"; segmentos: number; cor: string })
  /** Dado de uso: cada uso pode descer de dado (d12 → d10 → … → acabou). */
  | (ValueBase & { tipo: "dadoUso"; faces: number[]; cor: string })
  /**
   * Atributo: valor (+ bônus à mão, se `bonus`) + bônus dos itens = total. `mod`: modificador a partir de {valor}
   * (D&D: floor(({valor} - 10) / 2)). `teste`: rolagem ao tocar, com {total}, {mod} e qualquer variável.
   */
  | (ValueBase & { tipo: "atributo"; padrao?: number; bonus?: boolean; mod?: string; teste?: string; faixas?: RollBand[] })
  /**
   * Perícia: marcação (0 até `niveis`), atributo ligado e rolagem com {total} e {mod} do atributo, {marca} e
   * {bonus}. O valor fixo (sem os dados) vira a variável {chave}.
   */
  | (ValueBase & { tipo: "pericia"; atributo?: string; niveis: number; rotuloMarca?: string; formula: string; faixas?: RollBand[] })
  /** Imagem: a do modelo (`url`) ou, sem ela, cada ficha envia a sua. */
  | (NodeBase & { tipo: "imagem"; url?: string })
  /** Texto fixo do modelo (uma explicação, uma regra). */
  | (NodeBase & { tipo: "aviso"; texto: string })
  /** Os especiais: um de cada por ficha. */
  | (NodeBase & { tipo: "inventario" })
  | (NodeBase & { tipo: "corpo" })
  | (NodeBase & { tipo: "armas" })
  | (NodeBase & { tipo: "notas" });

export interface GroupNode extends NodeBase {
  tipo: "grupo";
  filhos: SheetNode[];
  /** Colunas da grade (1 a 4). */
  colunas: number;
  recolhivel?: boolean;
  /** Sem título nem moldura (só arruma os filhos). */
  semMoldura?: boolean;
}

/** Um molde que o jogador repete. As chaves de dentro valem só na entrada; fora, use soma(chave.campo). */
export interface RepeaterNode extends NodeBase {
  tipo: "repetidor";
  key: string;
  /** Nome de uma entrada, para o botão de acrescentar ("Habilidade"). */
  item: string;
  filhos: SheetNode[];
  /** Cartões (um por entrada) ou linhas (compacto, como uma tabela). */
  exibir: "cartoes" | "linhas";
  /** Tipos do compêndio que podem virar entradas desta lista (a lista "Habilidades" puxa habilidades). */
  fonte?: CompendiumSource[];
}

/** Tipos do compêndio que uma lista da ficha pode puxar. */
export const COMPENDIUM_SOURCES = ["habilidade", "pericia", "vantagem", "magia", "item", "arma", "armadura", "criatura", "personagem"] as const;
export type CompendiumSource = (typeof COMPENDIUM_SOURCES)[number];

export interface TabNode {
  tipo: "aba";
  id: string;
  label: string;
  visivelSe?: string;
  filhos: SheetNode[];
}

export type SheetNode = ElementNode | GroupNode | RepeaterNode;
export type NodeType = SheetNode["tipo"];
export type AnyNode = SheetNode | TabNode;

/** Moeda da campanha. `valor`: quanto vale em unidades da primeira moeda (a base vale 1). */
export interface Currency {
  id: string;
  nome: string;
  sigla: string;
  valor: number;
}

export interface SheetTemplate {
  versao: 3;
  /** Abas (se a primeira for aba, todas são) ou nós soltos (ficha de uma página só). */
  raiz: Array<TabNode | SheetNode>;
  /** Encaixes do corpo (onde os itens equipados ficam e quantos cabem). */
  slots: BodySlot[];
  moedas: Currency[];
}

// ─────────────────────────────── Ficha (valores) ───────────────────────────────

export interface ResourceValue {
  atual: number;
  /** Máximo escrito na ficha (quando o modelo não fixa). */
  max?: number;
  /** Fórmula escrita na ficha (quando o modelo não fixa). */
  maxFormula?: string;
}
export interface AttributeValue {
  valor: number;
  bonus: number;
}
export interface SkillValue {
  marca: number;
  bonus: number;
}
export interface Entry {
  id: string;
  valores: Record<string, Value>;
}
export type Value = string | number | boolean | ResourceValue | AttributeValue | SkillValue | Entry[];

export interface SheetValues {
  v: 3;
  valores: Record<string, Value>;
  inventario?: InventoryItem[];
  /** Por moeda (id). */
  dinheiro?: Record<string, number>;
  anotacoes?: NoteBlock[];
  /** A ficha de antes da conversão (para voltar sem perder nada). */
  legado?: { template: string; sheet: Record<string, unknown> };
}

// ─────────────────────────────── Catálogo (editor e validação) ───────────────────────────────

export const NODE_TYPES: Record<NodeType, { nome: string; descricao: string; icon: string; grupo: "Recipientes" | "Valores" | "Contagem" | "Rolagens" | "Especiais" }> = {
  grupo: { nome: "Grupo", descricao: "Um título com qualquer coisa dentro, em colunas. Pode ter grupos dentro.", icon: "layers", grupo: "Recipientes" },
  repetidor: { nome: "Lista repetível", descricao: "Um molde que o jogador repete: habilidades, magias, ataques.", icon: "plus", grupo: "Recipientes" },
  texto: { nome: "Texto", descricao: "Uma linha ou um texto longo (classe, história).", icon: "pencil", grupo: "Valores" },
  numero: { nome: "Número", descricao: "Nível, idade, CA escrita à mão.", icon: "hash", grupo: "Valores" },
  formula: { nome: "Fórmula", descricao: "Valor calculado: {nivel} * 100.", icon: "function", grupo: "Valores" },
  opcoes: { nome: "Opções", descricao: "Escolha numa lista.", icon: "list", grupo: "Valores" },
  marcador: { nome: "Sim / não", descricao: "Uma caixa de marcar.", icon: "check", grupo: "Valores" },
  recurso: { nome: "Recurso", descricao: "Atual e máximo: vida, mana, XP. Barra, ícones ou um ícone que enche.", icon: "heart", grupo: "Contagem" },
  trilha: { nome: "Trilha", descricao: "Marcas: estresse, testes de morte, cargas.", icon: "dots", grupo: "Contagem" },
  contador: { nome: "Contador", descricao: "Botões de + e −: munição, inspiração.", icon: "plusMinus", grupo: "Contagem" },
  relogio: { nome: "Relógio", descricao: "Círculo dividido em segmentos.", icon: "clock", grupo: "Contagem" },
  dadoUso: { nome: "Dado de uso", descricao: "Desce de dado a cada uso: d12, d10, d8…", icon: "dice", grupo: "Contagem" },
  atributo: { nome: "Atributo", descricao: "Valor, modificador e teste ao tocar no dado.", icon: "dice", grupo: "Rolagens" },
  pericia: { nome: "Perícia", descricao: "Marca de proficiência, atributo ligado e rolagem.", icon: "target", grupo: "Rolagens" },
  rolagem: { nome: "Rolagem", descricao: "Um botão de rolar com uma fórmula (1d20 + {forca}).", icon: "dice", grupo: "Rolagens" },
  imagem: { nome: "Imagem", descricao: "Retrato extra, brasão, mapa.", icon: "image", grupo: "Especiais" },
  aviso: { nome: "Texto fixo", descricao: "Uma explicação ou regra para quem joga.", icon: "info", grupo: "Especiais" },
  inventario: { nome: "Inventário", descricao: "Itens do compêndio ou avulsos, com as moedas.", icon: "box", grupo: "Especiais" },
  corpo: { nome: "Corpo", descricao: "Onde os itens equipados ficam e quantos cabem.", icon: "shield", grupo: "Especiais" },
  armas: { nome: "Armas", descricao: "As armas do inventário, com atacar.", icon: "sword", grupo: "Especiais" },
  notas: { nome: "Notas", descricao: "Texto, imagens e gravações de voz.", icon: "sheet", grupo: "Especiais" },
};

/** Só um por ficha. */
export const SINGLETONS: NodeType[] = ["inventario", "corpo", "armas", "notas"];

export const isContainer = (n: AnyNode): n is GroupNode | RepeaterNode | TabNode => n.tipo === "grupo" || n.tipo === "repetidor" || n.tipo === "aba";
export const hasKey = (n: AnyNode): n is Extract<SheetNode, { key: string }> => "key" in n && typeof (n as { key?: unknown }).key === "string";

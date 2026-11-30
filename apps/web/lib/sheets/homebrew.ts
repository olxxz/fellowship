import type { VoiceNote } from "@/components/sheet/VoiceNotes";
import type { InventoryItem } from "./inventory";
import type { NoteBlock } from "./notes";

/** Recurso com barra. `maxFormula`: o máximo escrito como fórmula ("{nivel} * 100"); a ficha mostra o total. */
export interface HbResource {
  atual: number;
  max: number;
  maxFormula?: string;
}
// Ficha do homebrew do grupo (a partir da ficha do Bjørn). Tudo é texto/número editável: as regras
// de cálculo do sistema ficam com o grupo; a ficha só guarda e ajuda a rolar.

export interface HbAttribute {
  nome: string;
  /** Nível/pontos do atributo (a primeira coluna da tabela). */
  nivel: number;
  /** Valor base e bônus (a segunda coluna, "8 + 4"). */
  valor: number;
  bonus: number;
}

export interface HbAbility {
  nome: string;
  nivel: number;
  max: number;
  descricao: string;
  /** Custo em mana/SP ("10 x nível"). */
  custo: string;
  /** Fórmula para rolar (dano/efeito). {nivel} = nível do personagem, {hab} = nível da habilidade. */
  formula: string;
}

export interface HbItem {
  nome: string;
  efeito: string;
}

export interface HbSlot {
  slot: string;
  itens: HbItem[];
}

export interface HbArtifact {
  nome: string;
  descricao: string;
}

export interface HomebrewSheet {
  /** Inventário ligado ao compêndio (efeitos e dano). */
  inventario?: InventoryItem[];
  /** Notas de voz: o sotaque, o jeito de falar, frases do personagem. */
  vozes?: VoiceNote[];
  /** Notas: texto, imagens e gravações (substitui `notas` e `vozes` das fichas antigas). */
  anotacoes?: NoteBlock[];
  classe: string;
  tendencia: string;
  nivel: number;
  xp: HbResource;
  hp: HbResource;
  sp: HbResource;
  /** Fórmula dos testes de atributo. {total} = valor + bônus, {nivel} = nível do atributo. */
  formulaTeste: string;
  atributos: { titulo: string; itens: HbAttribute[] }[];
  habilidades: HbAbility[];
  pericias: string[];
  vantagens: string[];
  desvantagens: string[];
  corpo: HbSlot[];
  dinheiro: number;
  mochila: string[];
  kills: string[];
  deaths: string[];
  artefatos: HbArtifact[];
  notas: string;
}

const attr = (nome: string): HbAttribute => ({ nome, nivel: 0, valor: 0, bonus: 0 });

/** Ficha vazia; com modelo, já vem com os grupos de atributos e a fórmula dele. */
export function emptyHomebrew(model?: { groups: Array<{ titulo: string; itens: string[] }>; formulaTeste: string }): HomebrewSheet {
  return {
    classe: "",
    tendencia: "",
    nivel: 1,
    xp: { atual: 0, max: 100 },
    hp: { atual: 10, max: 10 },
    sp: { atual: 10, max: 10 },
    formulaTeste: model?.formulaTeste ?? "1d20 + {total}",
    atributos: model
      ? model.groups.map((g) => ({ titulo: g.titulo, itens: g.itens.map(attr) }))
      : [
          { titulo: "Físicos", itens: ["Força", "Destreza", "Agilidade", "Resistência", "Inteligência"].map(attr) },
          { titulo: "Mentais", itens: ["Percepção", "Carisma", "Furtividade"].map(attr) },
        ],
    habilidades: [],
    pericias: [],
    vantagens: [],
    desvantagens: [],
    corpo: ["Cabeça", "Armadura", "Cinto", "Braços", "Dedos", "Offhand", "Mainhand"].map((slot) => ({ slot, itens: [] })),
    dinheiro: 0,
    mochila: [],
    kills: [],
    deaths: [],
    artefatos: [],
    notas: "",
  };
}

/** Completa uma ficha salva com os campos que faltarem (fichas antigas ou importadas). */
export function normalizeHomebrew(raw: unknown): HomebrewSheet {
  const base = emptyHomebrew();
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<HomebrewSheet>;
  const sheet = { ...base, ...s, xp: { ...base.xp, ...s.xp }, hp: { ...base.hp, ...s.hp }, sp: { ...base.sp, ...s.sp } };
  // A mochila virou o próprio inventário: os itens escritos nela entram no inventário (sem efeitos).
  if (sheet.mochila.length) {
    sheet.inventario = [...(sheet.inventario ?? []), ...sheet.mochila.filter((m) => m.trim()).map((nome, i) => ({ id: `mochila-${i}-${nome.slice(0, 12)}`, nome, kind: "item", equipado: false, qtd: 1, efeitos: [] }))];
    sheet.mochila = [];
  }
  return sheet;
}

/** Troca {total}, {nivel} e {hab} na fórmula. */
export function fillFormula(formula: string, vars: Record<string, number>) {
  return formula.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? 0));
}

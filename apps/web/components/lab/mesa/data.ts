// Protótipo da Mesa 1.0 (laboratório): dados de exemplo. Nada aqui vai ao banco; serve para sentir a interface
// (dois modelos de tela) com uma cena pronta: três personagens, dois carniçais e uma cripta.
import type { RollPayload } from "@fellowship/db";
import type { PlayerColor } from "@fellowship/ui";

export type LabRole = "mestre" | "jogador" | "espectador";
export type LabModel = "palco" | "mesa";
export type Weather = "nenhum" | "chuva" | "neve" | "brasas" | "nevoa";
export type Sound = "nenhum" | "chuva" | "vento" | "fogueira" | "masmorra";
export type Music = "nenhuma" | "calma" | "tensao";

export interface Ambience {
  clima: Weather;
  som: Sound;
  musica: Music;
}

export interface LabScene {
  id: string;
  nome: string;
  tipo: "mapa" | "ilustracao";
  arte?: "estrada" | "acampamento";
  ambiente: Ambience;
  /** O mapa no escuro: só a luz em volta dos personagens aparece. */
  escuro?: boolean;
  /** A narração que aparece ao entrar na cena. */
  abertura: string;
}

export interface PortraitSpec {
  pele: string;
  cabelo: string;
  estilo: "longo" | "curto" | "careca" | "capuz";
  barba?: boolean;
  elfa?: boolean;
  roupa: string;
  fundo: string;
  /** Rosto de criatura: olhos acesos, sem cabelo, boca de dentes. */
  criatura?: boolean;
}

export interface LabAction {
  id: string;
  nome: string;
  formula: string;
  tipo: "ataque" | "teste" | "cura";
  /** Ataque que acerta (total ≥ defesa do alvo) rola este dano e tira da vida do alvo. */
  dano?: string;
}

export interface LabActor {
  id: string;
  nome: string;
  titulo: string;
  tipo: "pc" | "monstro";
  cor: PlayerColor;
  hex: string;
  retrato: PortraitSpec;
  pvMax: number;
  /** Defesa: o ataque acerta com total igual ou maior. */
  ca: number;
  recurso?: { nome: string; max: number };
  acoes: LabAction[];
}

export interface LabToken {
  id: string;
  /** Em quadrados do mapa. */
  x: number;
  y: number;
}

export interface LabMessage {
  id: string;
  at: number;
  /** Id do personagem ou "mestre". */
  autor: string;
  tipo: "texto" | "narracao" | "rolagem" | "sistema";
  texto?: string;
  rolagem?: RollPayload;
}

export interface LabState {
  v: 2;
  cena: string;
  ambiente: Record<string, Ambience>;
  tokens: LabToken[];
  vida: Record<string, number>;
  recurso: Record<string, number>;
  combate: { ativo: boolean; ordem: string[]; vez: number; rodada: number };
  mensagens: LabMessage[];
  /** Carta mostrada a todos (id) ou nenhuma. */
  carta: string | null;
  ping: { x: number; y: number; cor: string; at: number } | null;
}

export const MASTER = { id: "mestre", nome: "Mestre", hex: "#d4a24c" } as const;

export const ACTORS: LabActor[] = [
  {
    id: "lira",
    nome: "Lira",
    titulo: "Elfa arqueira",
    tipo: "pc",
    cor: 1,
    hex: "#4fb3a9",
    retrato: { pele: "#e8c4a0", cabelo: "#e9e2cf", estilo: "longo", elfa: true, roupa: "#2f6b5e", fundo: "#173a36" },
    pvMax: 24,
    ca: 15,
    recurso: { nome: "Foco", max: 6 },
    acoes: [
      { id: "arco", nome: "Arco longo", formula: "1d20+6", tipo: "ataque", dano: "1d8+4" },
      { id: "percepcao", nome: "Percepção", formula: "1d20+5", tipo: "teste" },
      { id: "furtividade", nome: "Furtividade", formula: "1d20+7", tipo: "teste" },
    ],
  },
  {
    id: "bjorn",
    nome: "Bjørn",
    titulo: "Anão guerreiro",
    tipo: "pc",
    cor: 4,
    hex: "#d4a24c",
    retrato: { pele: "#d9a37e", cabelo: "#b5532e", estilo: "careca", barba: true, roupa: "#6b6f78", fundo: "#3a2a16" },
    pvMax: 38,
    ca: 17,
    recurso: { nome: "Fôlego", max: 3 },
    acoes: [
      { id: "machado", nome: "Machado", formula: "1d20+5", tipo: "ataque", dano: "1d12+3" },
      { id: "atletismo", nome: "Atletismo", formula: "1d20+5", tipo: "teste" },
      { id: "percepcao", nome: "Percepção", formula: "1d20+1", tipo: "teste" },
    ],
  },
  {
    id: "sefa",
    nome: "Sefa",
    titulo: "Clériga do Farol",
    tipo: "pc",
    cor: 2,
    hex: "#e07a5f",
    retrato: { pele: "#8d5a3b", cabelo: "#1d1712", estilo: "capuz", roupa: "#a8503a", fundo: "#3d1d16" },
    pvMax: 22,
    ca: 14,
    recurso: { nome: "Fé", max: 8 },
    acoes: [
      { id: "maca", nome: "Maça", formula: "1d20+3", tipo: "ataque", dano: "1d6+2" },
      { id: "cura", nome: "Palavra de cura", formula: "2d8+3", tipo: "cura" },
      { id: "religiao", nome: "Religião", formula: "1d20+5", tipo: "teste" },
    ],
  },
  ...(["a", "b"] as const).map(
    (l): LabActor => ({
      id: `carnical-${l}`,
      nome: `Carniçal ${l.toUpperCase()}`,
      titulo: "Morto faminto",
      tipo: "monstro",
      cor: 2,
      hex: "#c4383f",
      retrato: { pele: "#8f9c82", cabelo: "#2b2f27", estilo: "careca", roupa: "#3b3a33", fundo: "#1d2219", criatura: true },
      pvMax: 22,
      ca: 13,
      acoes: [
        { id: "garras", nome: "Garras", formula: "1d20+4", tipo: "ataque", dano: "2d4+2" },
        { id: "furtividade", nome: "Furtividade", formula: "1d20+2", tipo: "teste" },
      ],
    }),
  ),
];

export const actorById = (id: string) => ACTORS.find((a) => a.id === id);
export const PCS = ACTORS.filter((a) => a.tipo === "pc");

export const SCENES: LabScene[] = [
  {
    id: "cripta",
    nome: "Cripta de Vauss",
    tipo: "mapa",
    escuro: true,
    ambiente: { clima: "nevoa", som: "masmorra", musica: "tensao" },
    abertura: "A tocha estala. Do fundo da nave vem um som de unhas na pedra.",
  },
  {
    id: "estrada",
    nome: "Estrada para Vauss",
    tipo: "ilustracao",
    arte: "estrada",
    ambiente: { clima: "chuva", som: "chuva", musica: "calma" },
    abertura: "Três dias de chuva. A torre da cripta aparece entre as nuvens.",
  },
  {
    id: "acampamento",
    nome: "Acampamento",
    tipo: "ilustracao",
    arte: "acampamento",
    ambiente: { clima: "brasas", som: "fogueira", musica: "calma" },
    abertura: "A fogueira é a única luz por quilômetros. Alguém começa a contar uma história.",
  },
];

export const sceneById = (id: string) => SCENES.find((s) => s.id === id) ?? SCENES[0]!;

export const LETTER = {
  id: "carta",
  titulo: "Carta selada com cera preta",
  texto:
    "Irmãos do Farol,\n\nO sino da cripta tocou de novo esta noite. Não abram a porta do altar antes da lua cheia; o que dorme lá embaixo ainda lembra dos nossos nomes.\n\n— Irmão Aldo",
};

/** O mapa da cripta, em quadrados. As salas e corredores se sobrepõem; as paredes saem do contorno. */
export const MAP = {
  cols: 42,
  rows: 28,
  rooms: [
    { x: 2, y: 10, w: 8, h: 7 },
    { x: 10, y: 12, w: 6, h: 3 },
    { x: 16, y: 5, w: 13, h: 15 },
    { x: 29, y: 11, w: 4, h: 3 },
    { x: 33, y: 7, w: 7, h: 11 },
    { x: 21, y: 20, w: 3, h: 3 },
    { x: 17, y: 23, w: 11, h: 4 },
  ],
  doors: [
    { x: 9.5, y: 13.5, v: true },
    { x: 15.5, y: 13.5, v: true },
    { x: 32.5, y: 12.5, v: true },
    { x: 22.5, y: 22.5, v: false },
  ],
  pillars: [
    { x: 19, y: 8 },
    { x: 26, y: 8 },
    { x: 19, y: 16 },
    { x: 26, y: 16 },
  ],
  sarcophagi: [
    { x: 18, y: 24, w: 2, h: 2 },
    { x: 21.5, y: 24, w: 2, h: 2 },
    { x: 25, y: 24, w: 2, h: 2 },
  ],
  altar: { x: 36, y: 11, w: 2, h: 3 },
  braziers: [
    { x: 34.5, y: 8.5 },
    { x: 34.5, y: 16.5 },
  ],
};

export const LIGHT_RADIUS = 4.5;

export function initialState(): LabState {
  const ambiente = Object.fromEntries(SCENES.map((s) => [s.id, s.ambiente]));
  return {
    v: 2,
    cena: "cripta",
    ambiente,
    tokens: [
      { id: "lira", x: 13, y: 13 },
      { id: "bjorn", x: 14, y: 12 },
      { id: "sefa", x: 12, y: 14 },
      { id: "carnical-a", x: 22, y: 10 },
      { id: "carnical-b", x: 24, y: 15 },
    ],
    vida: { lira: 18, bjorn: 31, sefa: 20, "carnical-a": 22, "carnical-b": 22 },
    recurso: { lira: 4, bjorn: 2, sefa: 6 },
    combate: { ativo: true, ordem: ["lira", "carnical-a", "bjorn", "carnical-b", "sefa"], vez: 0, rodada: 1 },
    mensagens: [
      { id: "m1", at: 0, autor: "mestre", tipo: "narracao", texto: "A porta da cripta cede. O ar é frio e cheira a terra molhada." },
      { id: "m2", at: 0, autor: "bjorn", tipo: "texto", texto: "Eu entro primeiro. Se algo morder, que morda o anão." },
      { id: "m3", at: 0, autor: "lira", tipo: "texto", texto: "Tem alguma coisa se mexendo atrás das colunas." },
      { id: "m4", at: 0, autor: "mestre", tipo: "narracao", texto: "Dois vultos curvados se levantam entre os pilares. Rolem iniciativa." },
    ],
    carta: null,
    ping: null,
  };
}

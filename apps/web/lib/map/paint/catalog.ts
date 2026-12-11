// O que o editor de mapas sabe pintar e pôr: os terrenos (texturas com mapa de altura) e os objetos (recortes vistos
// de cima). Um pacote novo (outro bioma, um mod) é só outra lista igual a esta, apontando para os arquivos dele.
//
// Escala: 1 quadrado da grade = 1,5 m = 256 px na arte. O tamanho de cada objeto vem em quadrados.

import { pieceHeight, resolveState, type PieceBase, type PieceLight, type ResolvedState, type Volume } from "./pieces";

/** Quantos pixels da arte cabem num quadrado da grade. */
export const CELL = 256;

/** Os quatro terrenos que o pincel pinta (o mar é o que sobra onde não há terreno). */
export type TerrainId = "grama" | "pedra" | "terra" | "areia";
export const TERRAIN_IDS: TerrainId[] = ["grama", "pedra", "terra", "areia"];

export interface TerrainDef {
  id: TerrainId;
  label: string;
  /** A textura (emendável) e o mapa de altura dela (claro = alto). */
  color: string;
  height: string;
  /** Feita a partir de outra textura enquanto a arte própria não chega (a areia sai da terra, clareada). */
  derived?: "areia";
}

const BASE = "/lab/planicie";
/** O pacote do fogo (03): fogueira, braseiro, tochas, lampião, castiçal e as chamas. */
const FIRE = "/lab/fogo";

export const TERRAINS: Record<TerrainId, TerrainDef> = {
  grama: { id: "grama", label: "Grama", color: `${BASE}/terreno_grama_lisa_01.webp`, height: `${BASE}/terreno_grama_lisa_01_height.webp` },
  // O piso de pedra das casas também serve de chão: caminhos, praças, ruínas.
  pedra: { id: "pedra", label: "Pedra", color: `${BASE}/material_piso_pedra_01.webp`, height: `${BASE}/material_piso_pedra_01_height.webp` },
  terra: { id: "terra", label: "Terra batida", color: `${BASE}/terreno_terra_01.webp`, height: `${BASE}/terreno_terra_01_height.webp` },
  // Provisória: a terra clareada e amarelada. Sai quando o pacote trouxer a areia de praia.
  areia: { id: "areia", label: "Areia", color: `${BASE}/terreno_terra_01.webp`, height: `${BASE}/terreno_terra_01_height.webp`, derived: "areia" },
};

/**
 * Tipos de objeto, na ordem em que se empilham (de baixo para cima): detalhes rentes ao chão (sem sombra), objetos
 * e construções, e as copas das árvores por cima de tudo.
 */
export type AssetKind = "detalhe" | "objeto" | "estrutura" | "arvore";
export const KIND_ORDER: AssetKind[] = ["detalhe", "objeto", "estrutura", "arvore"];

/**
 * Uma peça do catálogo: imagem, tamanho, volumes (o que ocupa espaço e entre que alturas), a luz que vem junto e os
 * estados (outra imagem, outra luz). O formato das peças está em `pieces.ts`.
 * `url` pode ser "gerado:<nome>" para um desenho feito por código (`images.ts`), até a arte de verdade chegar.
 */
export interface AssetDef extends PieceBase {
  id: string;
  kind: AssetKind;
  /** Largura em quadrados (a altura segue a proporção da imagem). */
  size: number;
}

const rect = (x: number, y: number, w: number, h: number, bottom: number, top: number, label?: string): Volume => ({ shape: { type: "rect", x, y, w, h }, bottom, top, label });
const circle = (x: number, y: number, r: number, bottom: number, top: number, label?: string): Volume => ({ shape: { type: "circle", x, y, r }, bottom, top, label });

export const ASSETS: AssetDef[] = [
  {
    id: "carvalho",
    label: "Carvalho",
    url: `${BASE}/arvore_carvalho_01.webp`,
    kind: "arvore",
    size: 3,
    // O tronco até 3 m; dali para cima, a copa (o lampião alto perto da árvore faz sombra da copa no chão).
    volumes: [circle(0, 0, 0.05, 0, 3, "tronco"), circle(0, 0, 0.4, 3, 6, "copa")],
  },
  { id: "cabana", label: "Cabana de palha", url: `${BASE}/estrutura_cabana_palha_01.webp`, kind: "estrutura", size: 3, volumes: [rect(0, 0, 0.86, 0.9, 0, 4, "paredes")] },
  {
    id: "carroca",
    label: "Carroça",
    url: `${BASE}/prop_carroca_01.webp`,
    kind: "objeto",
    size: 2,
    // As rodas vão do chão; a caçamba fica no alto: a luz de baixo passa por baixo dela, mas não pelas rodas.
    volumes: [
      rect(-0.24, 0.02, 0.05, 0.18, 0, 0.9, "roda"),
      rect(0.24, 0.02, 0.05, 0.18, 0, 0.9, "roda"),
      rect(-0.24, 0.31, 0.05, 0.18, 0, 0.9, "roda"),
      rect(0.24, 0.31, 0.05, 0.18, 0, 0.9, "roda"),
      rect(0, 0.14, 0.42, 0.62, 0.6, 1.2, "caçamba"),
    ],
  },
  // O fogo (pacote 03): cada peça com os estados acesa e apagada; o mestre troca pelo menu do objeto (clique direito).
  {
    id: "fogueira",
    label: "Fogueira",
    url: `${FIRE}/fogo_fogueira_lenha_01_acesa.webp`,
    kind: "objeto",
    size: 1.4,
    volumes: [circle(0, 0, 0.42, 0, 0.3, "pedras e lenha")],
    light: { kind: "fogueira", height: 0.6 },
    states: [
      { id: "acesa", label: "Acesa" },
      { id: "apagada", label: "Apagada", url: `${FIRE}/fogo_fogueira_lenha_01_apagada.webp`, light: null },
      { id: "magica", label: "Fogo mágico", light: { kind: "magica", height: 0.6 } },
    ],
  },
  {
    id: "braseiro",
    label: "Braseiro",
    url: `${FIRE}/fogo_braseiro_01_acesa.webp`,
    kind: "objeto",
    size: 1,
    volumes: [circle(0, 0, 0.38, 0, 0.9, "bacia")],
    light: { kind: "braseiro", height: 1 },
    states: [
      { id: "acesa", label: "Aceso" },
      { id: "apagada", label: "Apagado", url: `${FIRE}/fogo_braseiro_01_apagada.webp`, light: null },
    ],
  },
  {
    id: "tochaChao",
    label: "Tocha de chão",
    url: `${FIRE}/fogo_tocha_chao_01_acesa.webp`,
    kind: "objeto",
    size: 0.5,
    height: 1.6,
    volumes: [circle(0, 0, 0.12, 0, 1.5, "haste")],
    light: { kind: "tocha", height: 1.6 },
    states: [
      { id: "acesa", label: "Acesa" },
      { id: "apagada", label: "Apagada", url: `${FIRE}/fogo_tocha_chao_01_apagada.webp`, light: null },
    ],
  },
  {
    id: "tochaParede",
    label: "Tocha de parede",
    url: `${FIRE}/fogo_tocha_parede_01_acesa.webp`,
    kind: "objeto",
    size: 0.5,
    height: 2.2,
    // A cabeça da tocha fica abaixo do suporte (a borda de cima da imagem encosta na parede).
    light: { kind: "tocha", y: 0.17, height: 2.2 },
    states: [
      { id: "acesa", label: "Acesa" },
      { id: "apagada", label: "Apagada", url: `${FIRE}/fogo_tocha_parede_01_apagada.webp`, light: null },
    ],
  },
  {
    id: "posteLampiao",
    label: "Poste com lampião",
    url: `${FIRE}/fogo_poste_lampiao_01_acesa.webp`,
    kind: "objeto",
    size: 1,
    height: 5,
    volumes: [circle(0, 0, 0.06, 0, 4.6, "poste")],
    // O vidro aceso já é o desenho da luz: sem chama por cima.
    light: { kind: "lampiao", height: 5, flame: false },
    states: [
      { id: "acesa", label: "Aceso" },
      { id: "apagada", label: "Apagado", url: `${FIRE}/fogo_poste_lampiao_01_apagada.webp`, light: null },
    ],
  },
  {
    id: "castical",
    label: "Castiçal",
    url: `${FIRE}/fogo_castical_01_acesa.webp`,
    kind: "objeto",
    size: 0.35,
    height: 0.25,
    light: { kind: "vela", height: 0.3 },
    states: [
      { id: "acesa", label: "Aceso" },
      { id: "apagada", label: "Apagado", url: `${FIRE}/fogo_castical_01_apagada.webp`, light: null },
    ],
  },
  { id: "trevo1", label: "Trevos", url: `${BASE}/decalque_trevo_01.webp`, kind: "detalhe", size: 0.5, height: 0.1 },
  { id: "trevo2", label: "Trevos (2)", url: `${BASE}/decalque_trevo_02.webp`, kind: "detalhe", size: 0.5, height: 0.1 },
  { id: "flores1", label: "Flores", url: `${BASE}/decalque_flores_01.webp`, kind: "detalhe", size: 0.5, height: 0.2 },
  { id: "flores2", label: "Flores (2)", url: `${BASE}/decalque_flores_02.webp`, kind: "detalhe", size: 0.5, height: 0.2 },
  { id: "gramaAlta", label: "Grama alta", url: `${BASE}/decalque_grama_alta_01.webp`, kind: "detalhe", size: 0.5, height: 0.4 },
];

export const assetById = (id: string) => ASSETS.find((a) => a.id === id);

/**
 * Ajustes feitos no editor de volumes (por peça e estado), por cima do catálogo. No laboratório ficam no navegador;
 * na Forja, irão para o banco junto com a peça.
 */
export type PieceEdit = { volumes?: Volume[]; light?: PieceLight | null };
const edits = new Map<string, PieceEdit>();
export function setPieceEdit(asset: string, state: string, edit: PieceEdit | null) {
  if (edit) edits.set(`${asset}:${state}`, edit);
  else edits.delete(`${asset}:${state}`);
}
export const pieceEdit = (asset: string, state: string) => edits.get(`${asset}:${state}`);

/** A peça num estado, com os ajustes do editor. */
export function pieceState(def: AssetDef, stateId?: string): ResolvedState {
  const r = resolveState(def, stateId);
  const e = edits.get(`${def.id}:${r.id}`);
  if (!e) return r;
  const volumes = e.volumes ?? r.volumes;
  return { ...r, volumes, light: e.light !== undefined ? e.light : r.light, height: def.height ?? pieceHeight(volumes, r.height) };
}

/** Os grupos do pincel de detalhes: o que ele espalha, sorteando entre os itens. */
export const DETAIL_SETS: Record<string, { label: string; ids: string[] }> = {
  misto: { label: "Misto", ids: ["trevo1", "trevo2", "flores1", "flores2", "gramaAlta", "gramaAlta"] },
  flores: { label: "Flores", ids: ["flores1", "flores2"] },
  trevos: { label: "Trevos", ids: ["trevo1", "trevo2"] },
  grama: { label: "Grama alta", ids: ["gramaAlta"] },
};

/**
 * Luzes que o mestre põe no mapa. A altura decide o que cada uma ilumina: o topo só do que é mais baixo que ela
 * (um lampião num poste de 4 m pega os telhados; a fogueira no chão, não). Paredes e o que é mais alto fazem sombra.
 */
export interface LightDef {
  id: string;
  label: string;
  /** Cor da luz (hex) e alcance em quadrados. */
  color: number;
  radius: number;
  /** Chama: a luz treme um pouco. */
  flicker: boolean;
  /** A altura da luz em metros (ilumina o topo do que for mais baixo que ela). */
  height: number;
  /**
   * O desenho da chama (tamanho em quadrados). `art: "fogueira"`: a chama pintada, laranja; sem, a chama cinza
   * tingida na cor da luz (a tocha laranja, a mágica azul, qualquer cor escolhida). `logs`: lenha embaixo (só na luz
   * solta; a peça Fogueira já é a lenha).
   */
  flame?: { size: number; art?: "fogueira" };
  logs?: boolean;
}

/** As chamas (a colorida e a cinza, para tingir) e a lenha da luz Fogueira posta solta. */
export const FLAME_ART = { fogueira: `${FIRE}/fogo_chama_fogueira_01.webp`, cinza: `${FIRE}/fogo_chama_fogueira_01_cinza.webp` };
export const LOGS_URL = `${FIRE}/fogo_fogueira_lenha_01_acesa.webp`;

export const LIGHTS: LightDef[] = [
  { id: "tocha", label: "Tocha", color: 0xffb35c, radius: 4, flicker: true, height: 1.5, flame: { size: 0.4 } },
  { id: "fogueira", label: "Fogueira", color: 0xff9a40, radius: 6, flicker: true, height: 0.6, flame: { size: 0.85, art: "fogueira" }, logs: true },
  { id: "lampiao", label: "Lampião alto", color: 0xffd9a0, radius: 5, flicker: true, height: 5, flame: { size: 0.25 } },
  { id: "braseiro", label: "Braseiro", color: 0xff9a40, radius: 5, flicker: true, height: 1, flame: { size: 0.55, art: "fogueira" } },
  { id: "vela", label: "Vela", color: 0xffc477, radius: 2.5, flicker: true, height: 0.3, flame: { size: 0.16 } },
  { id: "solta", label: "Luz solta (invisível)", color: 0xffe2b0, radius: 5, flicker: false, height: 2 },
  { id: "magica", label: "Luz mágica", color: 0x9fd4ff, radius: 4, flicker: true, height: 1, flame: { size: 0.6 } },
];

export const lightById = (id: string) => LIGHTS.find((l) => l.id === id);

/**
 * Materiais das casas: o piso e o telhado (texturas emendáveis, 1024 px = 4 quadrados), o topo da parede (faixa) e
 * as peças das aberturas (porta e janela, 1 quadrado). Um material novo é só mais uma linha.
 */
export interface MaterialDef {
  id: string;
  label: string;
  url: string;
}
export const FLOORS: MaterialDef[] = [
  { id: "madeira", label: "Tábuas", url: `${BASE}/material_piso_madeira_01.webp` },
  { id: "pedra", label: "Pedra", url: `${BASE}/material_piso_pedra_01.webp` },
];
export const ROOFS: MaterialDef[] = [
  { id: "palha", label: "Palha", url: `${BASE}/material_telhado_palha_01.webp` },
  { id: "barro", label: "Telha de barro", url: `${BASE}/material_telhado_barro_01.webp` },
  // Provisória: o piso de pedra serve de laje até o material próprio chegar.
  { id: "laje", label: "Laje de pedra", url: `${BASE}/material_piso_pedra_01.webp` },
];
export const WALL_URL = `${BASE}/material_parede_madeira_01.webp`;
export const DOOR_URL = `${BASE}/porta_madeira_01.webp`;
export const WINDOW_URL = `${BASE}/janela_madeira_01.webp`;

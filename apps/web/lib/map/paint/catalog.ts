// O que o editor de mapas sabe pintar e pôr: os terrenos (texturas com mapa de altura) e os objetos (recortes vistos
// de cima). Um pacote novo (outro bioma, um mod) é só outra lista igual a esta, apontando para os arquivos dele.
//
// Escala: 1 quadrado da grade = 1,5 m = 256 px na arte. O tamanho de cada objeto vem em quadrados.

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

export interface AssetDef {
  id: string;
  label: string;
  url: string;
  kind: AssetKind;
  /** Largura em quadrados (a altura segue a proporção da imagem). */
  size: number;
  /** Altura em metros (padrão; cada objeto pode mudar). Luz mais baixa que isto não ilumina o topo dele. */
  height: number;
  /**
   * O que bloqueia a luz de quem está mais baixo que o objeto, em frações da imagem (centro em 0, de −0,5 a 0,5):
   * retângulos [x, y, largura, altura] (as rodas da carroça, as paredes da cabana) ou o raio do tronco (árvores).
   */
  blockers?: Array<[number, number, number, number]>;
  trunk?: number;
  /** Uma luz que vem junto ao pôr o objeto (o id de um tipo de luz): a fogueira já acesa, o poste com lampião. */
  light?: string;
}

export const ASSETS: AssetDef[] = [
  { id: "carvalho", label: "Carvalho", url: `${BASE}/arvore_carvalho_01.webp`, kind: "arvore", size: 3, height: 6, trunk: 0.05 },
  { id: "cabana", label: "Cabana de palha", url: `${BASE}/estrutura_cabana_palha_01.webp`, kind: "estrutura", size: 3, height: 4, blockers: [[0, 0, 0.86, 0.9]] },
  {
    id: "carroca",
    label: "Carroça",
    url: `${BASE}/prop_carroca_01.webp`,
    kind: "objeto",
    size: 2,
    height: 1.2,
    // As quatro rodas (a caçamba fica no alto: a luz de baixo passa por baixo dela, mas não pelas rodas).
    blockers: [
      [-0.24, 0.02, 0.05, 0.18],
      [0.24, 0.02, 0.05, 0.18],
      [-0.24, 0.31, 0.05, 0.18],
      [0.24, 0.31, 0.05, 0.18],
    ],
  },
  { id: "trevo1", label: "Trevos", url: `${BASE}/decalque_trevo_01.webp`, kind: "detalhe", size: 0.5, height: 0.1 },
  { id: "trevo2", label: "Trevos (2)", url: `${BASE}/decalque_trevo_02.webp`, kind: "detalhe", size: 0.5, height: 0.1 },
  { id: "flores1", label: "Flores", url: `${BASE}/decalque_flores_01.webp`, kind: "detalhe", size: 0.5, height: 0.2 },
  { id: "flores2", label: "Flores (2)", url: `${BASE}/decalque_flores_02.webp`, kind: "detalhe", size: 0.5, height: 0.2 },
  { id: "gramaAlta", label: "Grama alta", url: `${BASE}/decalque_grama_alta_01.webp`, kind: "detalhe", size: 0.5, height: 0.4 },
];

export const assetById = (id: string) => ASSETS.find((a) => a.id === id);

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
  /** O desenho da chama, feito por código na cor da luz (tamanho em quadrados), e se tem lenha embaixo. */
  flame?: { size: number };
  logs?: boolean;
}

export const LIGHTS: LightDef[] = [
  { id: "tocha", label: "Tocha", color: 0xffb35c, radius: 4, flicker: true, height: 1.5, flame: { size: 0.4 } },
  { id: "fogueira", label: "Fogueira", color: 0xff9a40, radius: 6, flicker: true, height: 0.4, flame: { size: 0.85 }, logs: true },
  { id: "lampiao", label: "Lampião alto", color: 0xffd9a0, radius: 5, flicker: true, height: 4, flame: { size: 0.25 } },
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
];
export const WALL_URL = `${BASE}/material_parede_madeira_01.webp`;
export const DOOR_URL = `${BASE}/porta_madeira_01.webp`;
export const WINDOW_URL = `${BASE}/janela_madeira_01.webp`;
/** Altura das coisas, em metros (para as sombras: quanto mais alto, mais longe ela vai). */
export const HOUSE_HEIGHT_M = 4;
/** Espessura das paredes, em quadrados (o desenho e a luz usam a mesma). */
export const WALL_THICKNESS = 0.25;

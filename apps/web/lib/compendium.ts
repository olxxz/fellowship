import type { CompendiumKind } from "@fellowship/db";
import type { IconName } from "@fellowship/ui";

export const ENTRY_COLUMNS = "id, space_id, pack_id, number, kind, name, summary, body, image_url, image_credit, icon, color, data, tags, revealed, campaign_ids, source_pack_id, created_at, updated_at";
export const PACK_COLUMNS = "id, owner_id, name, description, cover_url, icon, color, is_public";

export const KINDS: Array<{ id: CompendiumKind; label: string; plural: string; icon: IconName }> = [
  { id: "personagem", label: "Personagem", plural: "Personagens", icon: "person" },
  { id: "criatura", label: "Criatura", plural: "Criaturas", icon: "claw" },
  { id: "item", label: "Item", plural: "Itens", icon: "box" },
  { id: "arma", label: "Arma", plural: "Armas", icon: "sword" },
  { id: "armadura", label: "Armadura", plural: "Armaduras", icon: "shield" },
  { id: "magia", label: "Magia", plural: "Magias", icon: "sparkle" },
  { id: "habilidade", label: "Habilidade", plural: "Habilidades", icon: "star" },
  { id: "pericia", label: "Perícia", plural: "Perícias", icon: "target" },
  { id: "vantagem", label: "Vantagem", plural: "Vantagens", icon: "plusMinus" },
  { id: "local", label: "Local", plural: "Locais", icon: "pin" },
  { id: "faccao", label: "Facção ou instituição", plural: "Facções e instituições", icon: "flag" },
  { id: "grupo", label: "Grupo", plural: "Grupos", icon: "users" },
  { id: "nota", label: "Nota", plural: "Notas", icon: "book" },
  { id: "documento", label: "Documento", plural: "Documentos", icon: "sheet" },
  // Mapa pintado no editor: a imagem, o arquivo para continuar editando e as paredes e luzes para a Mesa.
  { id: "mapa", label: "Mapa", plural: "Mapas", icon: "map" },
];
export const kindInfo = (k: CompendiumKind) => KINDS.find((x) => x.id === k)!;

/** Campos extras por tipo (guardados em `data`). */
export const KIND_FIELDS: Partial<Record<CompendiumKind, Array<{ key: string; label: string; placeholder?: string; type?: "text" | "number" | "formula" }>>> = {
  arma: [
    { key: "dano", label: "Dano", placeholder: "1d8+2", type: "formula" },
    { key: "encaixe", label: "Encaixe no corpo", placeholder: "Mão principal, Duas mãos" },
    { key: "tipoDano", label: "Tipo de dano", placeholder: "cortante, fogo…" },
    { key: "alcance", label: "Alcance", placeholder: "corpo a corpo, 18 m" },
    { key: "peso", label: "Peso", placeholder: "1,5 kg" },
    { key: "raridade", label: "Raridade", placeholder: "comum, rara…" },
  ],
  armadura: [
    { key: "defesa", label: "Defesa", placeholder: "+2", type: "number" },
    { key: "encaixe", label: "Encaixe no corpo", placeholder: "Armadura, Cabeça, Pés" },
    { key: "peso", label: "Peso" },
    { key: "raridade", label: "Raridade" },
  ],
  item: [
    { key: "encaixe", label: "Encaixe no corpo", placeholder: "Orelhas, Dedos, Cinto (vazio: não se equipa)" },
    { key: "ocupa", label: "Ocupa", placeholder: "1 (um par de brincos: 2)", type: "number" },
    { key: "peso", label: "Peso" },
    { key: "raridade", label: "Raridade" },
    { key: "valor", label: "Valor", placeholder: "50 po" },
  ],
  criatura: [
    { key: "vida", label: "Vida", placeholder: "11", type: "number" },
    { key: "defesa", label: "Defesa", placeholder: "13", type: "number" },
    { key: "ataque", label: "Ataque", placeholder: "Mordida +4, 2d4+2" },
    { key: "deslocamento", label: "Deslocamento", placeholder: "12 m" },
  ],
  personagem: [
    { key: "papel", label: "Papel", placeholder: "taberneiro, rival…" },
    { key: "vida", label: "Vida", type: "number" },
  ],
  habilidade: [
    { key: "nivel", label: "Nível", placeholder: "1", type: "number" },
    { key: "custo", label: "Custo", placeholder: "2 SP" },
    { key: "rolagem", label: "Rolagem", placeholder: "1d20 + {destreza}", type: "formula" },
    { key: "requisito", label: "Requisito", placeholder: "Nível 3, Destreza 4" },
  ],
  pericia: [
    { key: "atributo", label: "Atributo", placeholder: "Destreza" },
    { key: "rolagem", label: "Rolagem", placeholder: "1d20 + {destreza}", type: "formula" },
  ],
  vantagem: [
    { key: "tipo", label: "Tipo", placeholder: "Vantagem ou desvantagem" },
    { key: "custo", label: "Custo em pontos", placeholder: "2", type: "number" },
  ],
  magia: [
    { key: "nivel", label: "Nível / círculo", placeholder: "2" },
    { key: "custo", label: "Custo", placeholder: "4 PM" },
    { key: "dano", label: "Dano / efeito", placeholder: "3d6 fogo", type: "formula" },
    { key: "alcance", label: "Alcance" },
  ],
};

// Limpa o que vem do banco ou de um arquivo importado: tipos desconhecidos saem, campos faltando ganham padrão,
// ids e chaves repetidos são corrigidos. Tudo que lê um modelo passa por aqui.
import { normalizeSlots } from "../equipment";
import { normKey } from "../expr";
import { newId } from "./tree";
import { COMPENDIUM_SOURCES, NODE_TYPES, SINGLETONS, type Appearance, type CompendiumSource, type Currency, type IconRef, type Overflow, type RollBand, type SheetNode, type SheetTemplate, type SheetValues, type TabNode } from "./model";

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);
const nb = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const clampInt = (v: unknown, min: number, max: number, def: number) => {
  const n = nb(v);
  return n === undefined ? def : Math.max(min, Math.min(max, Math.round(n)));
};
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

const MAX_NODES = 1500;
const MAX_DEPTH = 8;

export function normalizeIcon(v: unknown): IconRef {
  const o = obj(v);
  if (typeof o.url === "string" && /^(https:\/\/|\/)/.test(o.url)) return { url: o.url.slice(0, 500) };
  return { nome: str(o.nome, 40) || "coracao" };
}

export function normalizeAppearance(v: unknown, fallback: Appearance["tipo"] = "barra"): Appearance {
  const o = obj(v);
  const tipo = o.tipo === "icones" || o.tipo === "enche" || o.tipo === "numero" || o.tipo === "barra" ? o.tipo : fallback;
  if (tipo === "icones") {
    const por = nb(o.porIcone);
    return { tipo, icone: normalizeIcon(o.icone), ...(por && por > 0 ? { porIcone: por } : {}) };
  }
  if (tipo === "enche") return { tipo, icone: normalizeIcon(o.icone) };
  return { tipo };
}

function normalizeOverflow(v: unknown): Overflow | undefined {
  const o = obj(v);
  const alvo = str(o.alvo, 60)?.trim();
  if (!alvo) return undefined;
  return { alvo, passo: nb(o.passo) ?? 1, ...(o.sobra === false ? { sobra: false } : {}), ...(o.desce === true ? { desce: true } : {}) };
}

function normalizeBands(v: unknown): RollBand[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const bands = v
    .map(obj)
    .filter((b) => typeof b.nome === "string" && b.nome.trim())
    .slice(0, 12)
    .map((b) => ({ nome: str(b.nome, 60)!, ...(str(b.de, 80)?.trim() ? { de: str(b.de, 80) } : {}), ...(str(b.ate, 80)?.trim() ? { ate: str(b.ate, 80) } : {}), ...(str(b.cor, 20) ? { cor: str(b.cor, 20) } : {}) }));
  return bands.length ? bands : undefined;
}

const COLOR = /^#[0-9a-f]{3,8}$/i;
const color = (v: unknown, def: string) => (typeof v === "string" && COLOR.test(v) ? v : def);

export function normalizeTemplate(raw: unknown): SheetTemplate {
  const r = obj(raw);
  const ids = new Set<string>();
  const singletons = new Set<string>();
  let count = 0;

  const uniqueId = (v: unknown) => {
    let id = typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : newId();
    while (ids.has(id)) id = newId();
    ids.add(id);
    return id;
  };

  // Chaves únicas por escopo (a raiz, ou cada repetidor).
  const node = (v: unknown, depth: number, keys: Set<string>): SheetNode | null => {
    const o = obj(v);
    const tipo = o.tipo as SheetNode["tipo"];
    if (!(tipo in NODE_TYPES) || count >= MAX_NODES || depth > MAX_DEPTH) return null;
    if (SINGLETONS.includes(tipo)) {
      if (singletons.has(tipo)) return null;
      singletons.add(tipo);
    }
    count++;
    const base = {
      id: uniqueId(o.id),
      label: str(o.label, 80) ?? NODE_TYPES[tipo].nome,
      ...(str(o.visivelSe, 300)?.trim() ? { visivelSe: str(o.visivelSe, 300) } : {}),
      ...(o.soMestre === true ? { soMestre: true } : {}),
      ...(nb(o.largura) && nb(o.largura)! > 1 ? { largura: clampInt(o.largura, 1, 4, 1) } : {}),
      ...(str(o.dica, 200)?.trim() ? { dica: str(o.dica, 200) } : {}),
    };
    const keyed = () => {
      let k = normKey(str(o.key, 60) ?? "") || normKey(base.label) || "campo";
      const root = k;
      for (let n = 2; keys.has(k); n++) k = `${root}${n}`;
      keys.add(k);
      return { ...base, key: k };
    };
    const children = (list: unknown, scope: Set<string>) => (Array.isArray(list) ? list.map((c) => node(c, depth + 1, scope)).filter((c): c is SheetNode => !!c) : []);
    switch (tipo) {
      case "grupo":
        return { ...base, tipo, colunas: clampInt(o.colunas, 1, 4, 1), filhos: children(o.filhos, keys), ...(o.recolhivel === true ? { recolhivel: true } : {}), ...(o.semMoldura === true ? { semMoldura: true } : {}) };
      case "repetidor": {
        const k = keyed();
        const fonte = Array.isArray(o.fonte) ? [...new Set(o.fonte.filter((x): x is CompendiumSource => (COMPENDIUM_SOURCES as readonly unknown[]).includes(x)))] : [];
        return { ...k, tipo, item: str(o.item, 40) || "Entrada", exibir: o.exibir === "linhas" ? "linhas" : "cartoes", filhos: children(o.filhos, new Set()), ...(fonte.length ? { fonte } : {}) };
      }
      case "texto":
        return { ...keyed(), tipo, ...(o.varias === true ? { varias: true } : {}), ...(str(o.placeholder, 120) ? { placeholder: str(o.placeholder, 120) } : {}) };
      case "numero": {
        const regra = normalizeOverflow(o.regra);
        return { ...keyed(), tipo, ...(nb(o.padrao) !== undefined ? { padrao: nb(o.padrao) } : {}), ...(str(o.min, 120)?.trim() ? { min: str(o.min, 120) } : {}), ...(str(o.max, 120)?.trim() ? { max: str(o.max, 120) } : {}), ...(regra ? { regra } : {}) };
      }
      case "formula":
        return { ...keyed(), tipo, formula: str(o.formula, 300) ?? "" };
      case "opcoes":
        return { ...keyed(), tipo, opcoes: Array.isArray(o.opcoes) ? o.opcoes.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60)).slice(0, 60) : [] };
      case "marcador":
        return { ...keyed(), tipo };
      case "rolagem": {
        const faixas = normalizeBands(o.faixas);
        return { ...keyed(), tipo, formula: str(o.formula, 200) ?? "", ...(faixas ? { faixas } : {}) };
      }
      case "recurso": {
        const regra = normalizeOverflow(o.regra);
        return { ...keyed(), tipo, cor: color(o.cor, "#e5534b"), aparencia: normalizeAppearance(o.aparencia), ...(str(o.max, 200)?.trim() ? { max: str(o.max, 200) } : {}), ...(regra ? { regra } : {}) };
      }
      case "trilha":
        return { ...keyed(), tipo, max: str(o.max, 120)?.trim() || "3", cor: color(o.cor, "#8e8cd8"), aparencia: normalizeAppearance(o.aparencia, "icones") };
      case "contador": {
        const regra = normalizeOverflow(o.regra);
        return { ...keyed(), tipo, cor: color(o.cor, "#d4a72c"), aparencia: normalizeAppearance(o.aparencia, "numero"), ...(str(o.min, 120)?.trim() ? { min: str(o.min, 120) } : {}), ...(str(o.max, 120)?.trim() ? { max: str(o.max, 120) } : {}), ...(regra ? { regra } : {}) };
      }
      case "relogio":
        return { ...keyed(), tipo, segmentos: clampInt(o.segmentos, 2, 24, 4), cor: color(o.cor, "#d4a72c") };
      case "dadoUso": {
        const faces = Array.isArray(o.faces) ? o.faces.filter((f): f is number => typeof f === "number" && f >= 2 && f <= 100).slice(0, 10) : [];
        return { ...keyed(), tipo, faces: faces.length ? faces : [12, 10, 8, 6, 4], cor: color(o.cor, "#5b8def") };
      }
      case "atributo": {
        const faixas = normalizeBands(o.faixas);
        return {
          ...keyed(),
          tipo,
          ...(nb(o.padrao) !== undefined ? { padrao: nb(o.padrao) } : {}),
          ...(o.bonus === true ? { bonus: true } : {}),
          ...(str(o.mod, 200)?.trim() ? { mod: str(o.mod, 200) } : {}),
          ...(str(o.teste, 200)?.trim() ? { teste: str(o.teste, 200) } : {}),
          ...(faixas ? { faixas } : {}),
        };
      }
      case "pericia": {
        const faixas = normalizeBands(o.faixas);
        return {
          ...keyed(),
          tipo,
          niveis: clampInt(o.niveis, 0, 5, 1),
          formula: str(o.formula, 200) ?? "1d20 + {mod}",
          ...(str(o.atributo, 60)?.trim() ? { atributo: normKey(str(o.atributo, 60)!) } : {}),
          ...(str(o.rotuloMarca, 60)?.trim() ? { rotuloMarca: str(o.rotuloMarca, 60) } : {}),
          ...(faixas ? { faixas } : {}),
        };
      }
      case "imagem":
        return { ...base, tipo, ...(typeof o.url === "string" && /^(https:\/\/|\/)/.test(o.url) ? { url: o.url.slice(0, 500) } : {}) };
      case "aviso":
        return { ...base, tipo, texto: str(o.texto, 2000) ?? "" };
      case "inventario":
      case "corpo":
      case "armas":
      case "notas":
        return { ...base, tipo };
    }
  };

  const rootKeys = new Set<string>();
  const list = Array.isArray(r.raiz) ? r.raiz : [];
  const isTabs = obj(list[0]).tipo === "aba";
  const raiz: SheetTemplate["raiz"] = isTabs
    ? list
        .map(obj)
        .filter((t) => t.tipo === "aba")
        .slice(0, 12)
        .map(
          (t): TabNode => ({
            tipo: "aba",
            id: uniqueId(t.id),
            label: str(t.label, 40) || "Aba",
            ...(str(t.visivelSe, 300)?.trim() ? { visivelSe: str(t.visivelSe, 300) } : {}),
            filhos: Array.isArray(t.filhos) ? t.filhos.map((c) => node(c, 1, rootKeys)).filter((c): c is SheetNode => !!c) : [],
          }),
        )
    : list.map((c) => node(c, 0, rootKeys)).filter((c): c is SheetNode => !!c);

  return { versao: 3, raiz, slots: r.slots ? normalizeSlots(r.slots) : [], moedas: normalizeCurrencies(r.moedas) };
}

export function normalizeCurrencies(v: unknown): Currency[] {
  if (!Array.isArray(v)) return [];
  const ids = new Set<string>();
  return v
    .map(obj)
    .filter((m) => typeof m.nome === "string" && m.nome.trim())
    .slice(0, 12)
    .map((m) => {
      let id = typeof m.id === "string" && /^[\w-]{1,40}$/.test(m.id) ? m.id : newId();
      while (ids.has(id)) id = newId();
      ids.add(id);
      const valor = nb(m.valor);
      return { id, nome: str(m.nome, 40)!, sigla: str(m.sigla, 8)?.trim() || str(m.nome, 3)!, valor: valor && valor > 0 ? valor : 1 };
    });
}

/** Ficha salva (v3): só garante a forma. Valores de nós que não existem mais ficam (o modelo pode voltar). */
export function normalizeValues(raw: unknown): SheetValues {
  const r = obj(raw);
  return {
    ...(r as Partial<SheetValues>),
    v: 3,
    valores: obj(r.valores) as SheetValues["valores"],
    ...(r.dinheiro && typeof r.dinheiro === "object" ? { dinheiro: obj(r.dinheiro) as Record<string, number> } : {}),
  };
}

export const isTemplateV3 = (raw: unknown) => obj(raw).versao === 3;
export const isValuesV3 = (raw: unknown) => obj(raw).v === 3;

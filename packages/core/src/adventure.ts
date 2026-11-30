// Aventura solo (livro-jogo): cenas ligadas por escolhas e testes. Por trás é JSON; o editor visual e a tela de
// jogar leem e escrevem este formato. O validador encontra as contradições "mecânicas" da história.
import { roll as rollDice, type RollResult } from "./dice";

export interface AdventureStat {
  key: string;
  nome: string;
  /** Bônus somado ao d20 nos testes. */
  valor: number;
}

/** `vida`: soma fixa (cura ou dano). `dano`: fórmula rolada nos dados e mostrada ao jogador (ex.: "1d4+1"). */
export type AdventureEffect = { flag: string } | { item: string } | { tirarItem: string } | { vida: number } | { dano: string } | { conhece: string };

/** Um dano rolado: a fórmula, os dados e quanto tirou. */
export interface AdventureDamage {
  formula: string;
  total: number;
  dice: Array<{ value: number; sides: number }>;
}

type Roller = (formula: string) => RollResult;
interface Ctx {
  rolar: Roller;
  danos: AdventureDamage[];
}
const newCtx = (rolar: Roller = (f) => rollDice(f)): Ctx => ({ rolar, danos: [] });

/**
 * Condição composta (recursiva): as peças pequenas se juntam com "todas", "alguma" e "não". O editor visual monta
 * esta árvore; o motor e o validador só percorrem. Ex.: tem a tocha E (conhece a Ilda OU não marcou "medo").
 */
export type AdventureCondition =
  | { item: string }
  | { flag: string }
  | { conhece: string }
  | { vida: { min?: number; max?: number } }
  | { nao: AdventureCondition }
  | { todas: AdventureCondition[] }
  | { alguma: AdventureCondition[] };

/** Para onde ir: uma cena, ou uma bifurcação que decide pela condição (também recursiva: o "senão" pode ser outra). */
export type AdventureGoto = string | { se: AdventureCondition; entao: AdventureGoto; senao: AdventureGoto };

/** Avalia uma condição contra o estado do jogador. */
export function checkCondition(c: AdventureCondition, s: Pick<AdventureState, "itens" | "flags" | "vida">): boolean {
  if ("item" in c) return s.itens.includes(c.item);
  if ("flag" in c) return s.flags.includes(c.flag);
  if ("conhece" in c) return s.flags.includes(`conhece:${c.conhece}`);
  if ("vida" in c) return (c.vida.min === undefined || s.vida >= c.vida.min) && (c.vida.max === undefined || s.vida <= c.vida.max);
  if ("nao" in c) return !checkCondition(c.nao, s);
  if ("todas" in c) return c.todas.every((x) => checkCondition(x, s));
  return c.alguma.some((x) => checkCondition(x, s));
}

/** Resolve o destino até chegar numa cena. */
export function resolveGoto(g: AdventureGoto, s: Pick<AdventureState, "itens" | "flags" | "vida">): string {
  return typeof g === "string" ? g : resolveGoto(checkCondition(g.se, s) ? g.entao : g.senao, s);
}

/** Todas as cenas a que um destino pode levar (para o mapa, a árvore e o validador). */
export function gotoTargets(g: AdventureGoto | undefined): string[] {
  if (g === undefined) return [];
  return typeof g === "string" ? [g] : [...gotoTargets(g.entao), ...gotoTargets(g.senao)];
}

/** Destinos possíveis de uma escolha (ir, sucesso e falha, com as bifurcações abertas). */
export function choiceTargets(c: AdventureChoice): string[] {
  return [...gotoTargets(c.ir), ...gotoTargets(c.teste?.sucesso), ...gotoTargets(c.teste?.falha)];
}

/** O formato curto antigo ("precisa") vira condição. */
export function choiceCondition(c: AdventureChoice): AdventureCondition | null {
  const parts: AdventureCondition[] = [];
  const p = c.precisa;
  if (p?.item) parts.push({ item: p.item });
  if (p?.semItem) parts.push({ nao: { item: p.semItem } });
  if (p?.flag) parts.push({ flag: p.flag });
  if (p?.semFlag) parts.push({ nao: { flag: p.semFlag } });
  if (c.se) parts.push(c.se);
  return parts.length === 0 ? null : parts.length === 1 ? parts[0]! : { todas: parts };
}

/** Itens, flags e personagens que uma condição consulta (para o validador avisar dos que ninguém dá). */
function conditionRefs(c: AdventureCondition, out: { item: string[]; flag: string[]; conhece: string[] } = { item: [], flag: [], conhece: [] }) {
  if ("item" in c) out.item.push(c.item);
  else if ("flag" in c) out.flag.push(c.flag);
  else if ("conhece" in c) out.conhece.push(c.conhece);
  else if ("nao" in c) conditionRefs(c.nao, out);
  else if ("todas" in c) c.todas.forEach((x) => conditionRefs(x, out));
  else if ("alguma" in c) c.alguma.forEach((x) => conditionRefs(x, out));
  return out;
}

function gotoConditions(g: AdventureGoto | undefined): AdventureCondition[] {
  return g === undefined || typeof g === "string" ? [] : [g.se, ...gotoConditions(g.entao), ...gotoConditions(g.senao)];
}

export interface AdventureCheck {
  /** Chave do atributo (em `stats`). */
  stat: string;
  /** Dificuldade: passa com 1d20 + atributo ≥ cd. */
  cd: number;
  sucesso: AdventureGoto;
  falha: AdventureGoto;
  /** Efeitos extras da falha (ex.: { vida: -3 }). */
  efeitosFalha?: AdventureEffect[];
}

export interface AdventureChoice {
  texto: string;
  /** Vai direto para a cena. Uma escolha tem `ir` ou `teste`. */
  ir?: AdventureGoto;
  teste?: AdventureCheck;
  /** Só aparece com estas condições (formato curto; o "se" faz o mesmo e mais). */
  precisa?: { item?: string; flag?: string; semFlag?: string; semItem?: string };
  /** Só aparece se a condição (composta) bater. */
  se?: AdventureCondition;
  efeitos?: AdventureEffect[];
}

export interface AdventureScene {
  titulo: string;
  /** Parágrafos separados por linha em branco. */
  texto: string;
  /** Imagem da cena (endereço), acima do texto. */
  imagem?: string;
  /** Desenho em texto (ASCII), mostrado em fonte monoespaçada. Fica a critério de quem escreve. */
  arte?: string;
  /** Segunda camada da arte, do mesmo tamanho: "1" pinta o caractere na cor forte (contornos), "0" na suave. */
  arteCamadas?: string;
  /** Efeitos ao entrar na cena. */
  efeitos?: AdventureEffect[];
  escolhas?: AdventureChoice[];
  /** Cena final (sem escolhas). */
  fim?: "vitoria" | "parcial" | "derrota";
  /** Nota só para quem mestra (aparece no roteiro, nunca para os jogadores). */
  mestre?: string;
  /** Cena secreta (ex.: final escondido): não aparece na árvore até alguém chegar nela. */
  secreto?: boolean;
}

/** Lugar da história: vira entrada do compêndio quando a aventura é levada para uma campanha. */
export interface AdventurePlace {
  nome: string;
  descricao: string;
  /** Cenas que acontecem aqui (a primeira empresta a arte, se o lugar não tiver a sua). */
  cenas?: string[];
  arte?: string;
  imagem?: string;
}

/** O que só o mestre sabe: a verdade por trás da história e como conduzir a mesa. */
export interface AdventureGuide {
  /** A história em poucas linhas, com o segredo. */
  verdade: string;
  /** Dicas para conduzir (ritmo, tom, como adaptar para um grupo). */
  dicas?: string[];
}

export interface AdventureItem {
  nome: string;
  /** O que é, de onde veio, para que pode servir (sem entregar a solução). */
  descricao?: string;
  /** Desenho em texto (ASCII), pequeno. */
  arte?: string;
  arteCamadas?: string;
  /** Ilustração (endereço); tem preferência sobre a arte em texto. */
  imagem?: string;
}

/** Personagem que o jogador encontra (aparece em "Quem você conheceu" depois do efeito { conhece }). */
export interface AdventureNpc {
  nome: string;
  descricao: string;
  arte?: string;
  arteCamadas?: string;
  imagem?: string;
}

/** Quem o jogador é: pode ser "você" sem rosto (mais imersivo) ou alguém com nome e passado. */
export interface AdventureCharacter {
  nome?: string;
  descricao: string;
}

export interface Adventure {
  id: string;
  titulo: string;
  resumo: string;
  autor: string;
  /** Minutos, mais ou menos. */
  duracao: number;
  genero: string;
  /** Duas letras para o ícone na barra e a cor dele. */
  sigla: string;
  cor: string;
  inicio: string;
  /** Cena para onde vai quem chega a 0 de vida. */
  derrota: string;
  vida: number;
  stats: AdventureStat[];
  /** Itens (chave → nome, ou nome e descrição). */
  itens: Record<string, string | AdventureItem>;
  /** Abertura antes da primeira cena: capa (ASCII), quem você é e o tom. */
  capa?: string;
  capaCamadas?: string;
  /** Ilustração da abertura; tem preferência sobre a capa em texto. */
  capaImagem?: string;
  /** Faixa larga (3:1) para a vitrine e o topo da barra; na direção de arte das sagas, ASCII renderizado em imagem. */
  banner?: string;
  /** Ícone quadrado (barra de Cenários e cartões pequenos). */
  icone?: string;
  personagem?: AdventureCharacter;
  /** Personagens da história (chave → ficha). */
  personagens?: Record<string, AdventureNpc>;
  prologo?: string;
  /** Lugares (para jogar em campanha). */
  locais?: Record<string, AdventurePlace>;
  /** Roteiro do mestre (para jogar em campanha). */
  guia?: AdventureGuide;
  /** Histórias ligadas: mesma saga, lidas em ordem (prelúdio, principal...). */
  saga?: AdventureSaga;
  cenas: Record<string, AdventureScene>;
}

export interface AdventureSaga {
  id: string;
  nome: string;
  ordem: number;
  /** Como esta história aparece na saga ("Prelúdio", "Capítulo 1"...). */
  rotulo?: string;
  /** Capítulos de uma história só: os itens e as marcas do capítulo anterior seguem para este. */
  continua?: boolean;
}

/** O que vem do capítulo anterior (itens e marcas). */
export interface AdventureCarry {
  itens?: string[];
  flags?: string[];
}

export interface AdventureState {
  cena: string;
  vida: number;
  itens: string[];
  flags: string[];
  /** Cenas por onde passou, em ordem (para o "voltar" e o resumo no fim). */
  caminho: string[];
}

export function startAdventure(a: Adventure, carry: AdventureCarry = {}): AdventureState {
  // Itens do capítulo anterior só seguem se este capítulo conhece o item; as marcas seguem todas.
  const itens = (carry.itens ?? []).filter((i) => i in a.itens);
  const flags = [...new Set(carry.flags ?? [])];
  return enter(a, { cena: a.inicio, vida: a.vida, itens, flags, caminho: [] }, a.inicio, newCtx());
}

/** Marcas e itens que uma aventura dá e que ela pergunta (para ligar capítulos e para o validador). */
export function adventureUsage(a: Adventure) {
  const da = { item: new Map<string, string[]>(), flag: new Map<string, string[]>() };
  const usa = { item: new Map<string, string[]>(), flag: new Map<string, string[]>() };
  const add = (m: Map<string, string[]>, k: string, cena: string) => m.set(k, [...new Set([...(m.get(k) ?? []), cena])]);
  for (const [id, scene] of Object.entries(a.cenas)) {
    const effects = [...(scene.efeitos ?? []), ...(scene.escolhas ?? []).flatMap((c) => [...(c.efeitos ?? []), ...(c.teste?.efeitosFalha ?? [])])];
    for (const e of effects) {
      if ("item" in e) add(da.item, e.item, id);
      if ("flag" in e) add(da.flag, e.flag, id);
    }
    for (const c of scene.escolhas ?? []) {
      const conds = [choiceCondition(c), ...gotoConditions(c.ir), ...gotoConditions(c.teste?.sucesso), ...gotoConditions(c.teste?.falha)].filter((x): x is AdventureCondition => !!x);
      for (const cond of conds) {
        const r = conditionRefs(cond);
        r.item.forEach((k) => add(usa.item, k, id));
        r.flag.forEach((k) => add(usa.flag, k, id));
      }
    }
  }
  return { da, usa };
}

function apply(a: Adventure, s: AdventureState, effects: AdventureEffect[] = [], ctx: Ctx): AdventureState {
  const next = { ...s, itens: [...s.itens], flags: [...s.flags] };
  for (const e of effects) {
    if ("flag" in e && !next.flags.includes(e.flag)) next.flags.push(e.flag);
    if ("item" in e && !next.itens.includes(e.item)) next.itens.push(e.item);
    if ("tirarItem" in e) next.itens = next.itens.filter((i) => i !== e.tirarItem);
    if ("conhece" in e && !next.flags.includes(`conhece:${e.conhece}`)) next.flags.push(`conhece:${e.conhece}`);
    if ("vida" in e) next.vida = Math.min(a.vida, next.vida + e.vida);
    if ("dano" in e) {
      const r = ctx.rolar(e.dano);
      const total = Math.max(0, r.total);
      ctx.danos.push({ formula: r.formula, total, dice: r.dice.filter((d) => !d.discarded).map((d) => ({ value: d.value, sides: d.sides })) });
      next.vida -= total;
    }
  }
  return next;
}

function enter(a: Adventure, s: AdventureState, cena: string, ctx: Ctx): AdventureState {
  if (s.vida <= 0 && cena !== a.derrota) return enter(a, s, a.derrota, ctx);
  const scene = a.cenas[cena]!;
  const next = apply(a, { ...s, cena, caminho: [...s.caminho, cena] }, scene.efeitos, ctx);
  return next.vida <= 0 && cena !== a.derrota ? enter(a, next, a.derrota, ctx) : next;
}

/** Escolhas visíveis agora (as condições batem). */
export function visibleChoices(a: Adventure, s: AdventureState): AdventureChoice[] {
  return (a.cenas[s.cena]?.escolhas ?? []).filter((c) => {
    const cond = choiceCondition(c);
    return !cond || checkCondition(cond, s);
  });
}

/**
 * Escolhe; com teste, `d20` é o dado rolado (1–20). `rolar` rola as fórmulas de dano (padrão: aleatório).
 * Devolve o novo estado, o teste (se houve), os danos rolados e quanto a vida mudou.
 */
export function choose(a: Adventure, s: AdventureState, choice: AdventureChoice, d20?: number, rolar?: Roller) {
  const ctx = newCtx(rolar);
  let next = apply(a, s, choice.efeitos, ctx);
  let check: { roll: number; bonus: number; total: number; cd: number; ok: boolean; stat: string } | null = null;
  let target: AdventureGoto = choice.ir!;
  if (choice.teste) {
    const t = choice.teste;
    const bonus = a.stats.find((x) => x.key === t.stat)?.valor ?? 0;
    const roll = d20 ?? 1 + Math.floor(Math.random() * 20);
    const total = roll + bonus;
    const ok = total >= t.cd;
    if (!ok) next = apply(a, next, t.efeitosFalha, ctx);
    check = { roll, bonus, total, cd: t.cd, ok, stat: t.stat };
    target = ok ? t.sucesso : t.falha;
  }
  const state = enter(a, next, resolveGoto(target, next), ctx);
  return { state, check, danos: ctx.danos, vida: state.vida - s.vida };
}

/** Problemas da história: links quebrados, cenas inalcançáveis, becos sem saída, itens e flags que ninguém dá. */
/** `externos`: itens e marcas que vêm de capítulos anteriores (não são erro se nenhuma cena daqui os dá). */
export function validateAdventure(a: Adventure, { externos }: { externos?: AdventureCarry } = {}): string[] {
  const errors: string[] = [];
  const ids = new Set(Object.keys(a.cenas));
  const stats = new Set(a.stats.map((s) => s.key));
  const given = { item: new Set<string>(), flag: new Set<string>() };
  const collect = (effects?: AdventureEffect[]) =>
    effects?.forEach((e) => {
      if ("item" in e) given.item.add(e.item);
      if ("flag" in e) given.flag.add(e.flag);
    });
  externos?.itens?.forEach((i) => given.item.add(i));
  externos?.flags?.forEach((f) => given.flag.add(f));
  for (const scene of Object.values(a.cenas)) {
    collect(scene.efeitos);
    scene.escolhas?.forEach((c) => {
      collect(c.efeitos);
      collect(c.teste?.efeitosFalha);
    });
  }

  if (!ids.has(a.inicio)) errors.push(`Cena inicial "${a.inicio}" não existe.`);
  if (!ids.has(a.derrota)) errors.push(`Cena de derrota "${a.derrota}" não existe.`);
  for (const [id, scene] of Object.entries(a.cenas)) {
    const choices = scene.escolhas ?? [];
    if (scene.fim && choices.length) errors.push(`"${id}" é final mas tem escolhas.`);
    if (!scene.fim && !choices.length) errors.push(`"${id}" não tem saída (sem escolhas e não é final).`);
    choices.forEach((c, i) => {
      const where = `"${id}", escolha ${i + 1} ("${c.texto}")`;
      if (!c.ir === !c.teste) errors.push(`${where}: precisa de "ir" ou de "teste" (só um).`);
      for (const target of choiceTargets(c)) if (!ids.has(target)) errors.push(`${where}: a cena "${target}" não existe.`);
      if (c.teste && !stats.has(c.teste.stat)) errors.push(`${where}: o atributo "${c.teste.stat}" não existe.`);
      const conds = [choiceCondition(c), ...gotoConditions(c.ir), ...gotoConditions(c.teste?.sucesso), ...gotoConditions(c.teste?.falha)].filter((x): x is AdventureCondition => !!x);
      for (const cond of conds) {
        const refs = conditionRefs(cond);
        for (const it of refs.item) if (!given.item.has(it)) errors.push(`${where}: pergunta pelo item "${it}", que nenhuma cena dá.`);
        for (const f of refs.flag) if (!given.flag.has(f)) errors.push(`${where}: pergunta por "${f}", que nenhuma cena marca.`);
        for (const p of refs.conhece) if (!a.personagens?.[p]) errors.push(`${where}: o personagem "${p}" não existe em "personagens".`);
      }
    });
    for (const e of [...(scene.efeitos ?? []), ...choices.flatMap((c) => [...(c.efeitos ?? []), ...(c.teste?.efeitosFalha ?? [])])]) {
      if ("item" in e && !(e.item in a.itens)) errors.push(`"${id}": o item "${e.item}" não tem nome em "itens".`);
      if ("conhece" in e && !a.personagens?.[e.conhece]) errors.push(`"${id}": o personagem "${e.conhece}" não existe em "personagens".`);
      if ("dano" in e) {
        try {
          rollDice(e.dano);
        } catch {
          errors.push(`"${id}": a fórmula de dano "${e.dano}" não é válida.`);
        }
      }
    }
    // Cena sem saída depois dos filtros: todas as escolhas com condição.
    if (choices.length && choices.every((c) => choiceCondition(c))) errors.push(`"${id}": todas as escolhas têm condição; pode virar beco sem saída.`);
  }

  // Alcance a partir do início (as condições não contam: é o mapa da história).
  const seen = new Set<string>([a.derrota]);
  const queue = [a.inicio];
  while (queue.length) {
    const id = queue.pop()!;
    if (seen.has(id) && id !== a.derrota) continue;
    seen.add(id);
    for (const c of a.cenas[id]?.escolhas ?? []) for (const t of choiceTargets(c)) if (!seen.has(t)) queue.push(t);
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`"${id}" não é alcançável a partir do início.`);
  for (const [k, l] of Object.entries(a.locais ?? {})) for (const c of l.cenas ?? []) if (!ids.has(c)) errors.push(`Lugar "${k}": a cena "${c}" não existe.`);
  if (![...Object.values(a.cenas)].some((s) => s.fim === "vitoria")) errors.push("A aventura não tem nenhum final de vitória.");
  return errors;
}

/** Nome e descrição de um item, aceitando o formato curto (só o nome). */
export function itemInfo(a: Adventure, key: string): AdventureItem {
  const it = a.itens[key];
  return typeof it === "string" ? { nome: it } : (it ?? { nome: key });
}

/** Personagens que o jogador já conheceu, na ordem em que apareceram. */
export function knownNpcs(a: Adventure, s: AdventureState): Array<AdventureNpc & { id: string }> {
  return s.flags
    .filter((f) => f.startsWith("conhece:"))
    .map((f) => f.slice(8))
    .filter((id) => a.personagens?.[id])
    .map((id) => ({ id, ...a.personagens![id]! }));
}

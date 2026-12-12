// As construções do editor de mapas (casas, torres, pátios, muralhas), só a geometria (sem desenho): onde ficam as
// paredes, as portas e as janelas, e as medidas do telhado. O desenho mora em components/lab/pintar/HouseLayer.ts;
// a Mesa usa wallsForMesa() para as paredes de verdade (que bloqueiam a visão).
//
// Uma construção é um CONTORNO (outline) de qualquer formato, em quadrados, fora ou dentro da grade:
// - fechado (o normal): casa, torre, salão, pátio. Tem piso (ou não) e telhado (ou não);
// - aberto (`open`): uma muralha, só a parede ao longo da linha.
// As portas e janelas ficam numa posição do perímetro (ver outline.ts): funcionam em parede reta ou curva.
//
// Mapas antigos guardavam a casa como retângulo (x, y, w, h) com as aberturas por lado; normalizeHouse() converte.

import { contains, edgesOf, maxRoofDepth, perimeter, pointAt, project, rectangleEnds, rectShape, cleanOutline, type Pt } from "./outline";

export interface Opening {
  /** Onde fica o MEIO da abertura: a posição no perímetro, em quadrados, a partir do primeiro ponto do contorno. */
  at: number;
  /** Largura em quadrados. Sem: 1 (a porta e a janela comuns). Porta de 2 ou 3: porta dupla, portão. */
  width?: number;
  kind: "porta" | "janela";
  /** Porta aberta: deixa passar a luz (e a visão, na Mesa). Fechada, é parede. */
  aberta?: boolean;
}

export interface House {
  id: number;
  /** O contorno, em quadrados. Fechado: sentido horário na tela (cleanOutline garante). */
  outline: Pt[];
  /** Linha aberta: uma muralha (só a parede; sem piso nem telhado). */
  open?: boolean;
  /** Os materiais (ids do catálogo). Piso "" = sem piso (pátio, ruína: o chão do mapa aparece). */
  floor: string;
  roof: string;
  /** Sem: a primeira parede da lista (madeira). */
  wall?: string;
  /** Cor de cada material (hex); sem: a cor natural da textura. */
  colors?: { floor?: number; roof?: number; wall?: number };
  openings: Opening[];
  /** As medidas (sem: as padrão, em HOUSE_DEFAULTS). Ver houseDims(). */
  wallHeight?: number;
  wallThickness?: number;
  roofShape?: RoofShape;
  roofPitch?: number;
  eave?: number;
  /** O andar (0 = térreo, sem: térreo). A construção do primeiro andar fica em cima da do térreo. */
  level?: number;
  /** Ameias no alto da parede (muralha, pátio sem telhado): a parede fica MERLON_HEIGHT mais alta nas ameias. */
  battlements?: boolean;
}

/**
 * A altura de um andar, em metros: o piso do primeiro andar fica a 3 m do chão. Serve para comparar luzes de andares
 * diferentes (o lampião alto do térreo ilumina o telhado do primeiro andar se passar dessa altura mais a do telhado).
 */
export const LEVEL_HEIGHT = 3;

/**
 * Formatos de telhado:
 * - quatro: águas iguais descendo para todos os lados (na redonda, vira um cone; no L, cumeeiras que se cruzam);
 * - duas: só no retângulo, as pontas ficam em empena (nos outros formatos, vira quatro águas);
 * - laje: plano, com mureta;
 * - ameias: plano, com as ameias dos castelos em volta (torres, torreões, o alto da muralha);
 * - nenhum: sem telhado (pátio, ruína, curral).
 */
export type RoofShape = "quatro" | "duas" | "laje" | "ameias" | "nenhum";

/**
 * As medidas padrão. Alturas em metros; espessura e beiral em quadrados (1 quadrado = 1,5 m); inclinação do telhado
 * em graus.
 */
export const HOUSE_DEFAULTS = { wallHeight: 3, wallThickness: 0.25, roofShape: "quatro" as RoofShape, roofPitch: 35, eave: 0.22 };

/** A altura das ameias (e da mureta da laje), em metros: quanto sobem acima do topo da parede. */
export const MERLON_HEIGHT = 1.1;
const PARAPET_HEIGHT = 0.3;

/** Metros por quadrado. */
export const METERS = 1.5;

/** Se a construção tem telhado (de qualquer tipo, laje e ameias contam). */
export const hasRoof = (h: House) => !h.open && houseDims(h).roofShape !== "nenhum";

/** Os lados que viram empena no telhado de duas águas (só no retângulo: os dois lados curtos). */
export function roofGables(h: House): Set<number> {
  const ends = h.roofShape === "duas" ? rectangleEnds(h.outline) : null;
  return new Set(ends ?? []);
}

// A profundidade máxima do telhado (a cumeeira) custa uma amostragem: guardada por contorno (o contorno é trocado
// inteiro quando a casa muda, então a chave antiga simplesmente some).
const depthCache = new WeakMap<Pt[], Map<string, number>>();
function roofDepthOf(h: House): number {
  const gables = roofGables(h);
  const key = [...gables].join(",");
  let m = depthCache.get(h.outline);
  if (!m) depthCache.set(h.outline, (m = new Map()));
  let d = m.get(key);
  if (d === undefined) m.set(key, (d = maxRoofDepth(h.outline, gables)));
  return d;
}

/**
 * As medidas que valem numa construção, e as alturas que saem delas: `rise` é quanto o telhado sobe acima da parede
 * e `ridge` o ponto mais alto (a cumeeira, o alto das ameias), o que a luz usa para saber se passa por cima.
 */
export function houseDims(h: House) {
  const d = { ...HOUSE_DEFAULTS, ...definedOnly({ wallHeight: h.wallHeight, wallThickness: h.wallThickness, roofShape: h.roofShape, roofPitch: h.roofPitch, eave: h.eave }) };
  if (h.open) d.roofShape = "nenhum";
  // Duas águas fora do retângulo não existe: vira quatro águas.
  if (d.roofShape === "duas" && !rectangleEnds(h.outline)) d.roofShape = "quatro";
  const pitched = d.roofShape === "quatro" || d.roofShape === "duas";
  // O telhado sobe da parede até o meio (a maior profundidade, mais o beiral), na inclinação escolhida.
  const rise = pitched
    ? (roofDepthOf(h) + d.eave) * METERS * Math.tan((d.roofPitch * Math.PI) / 180)
    : d.roofShape === "laje"
      ? PARAPET_HEIGHT
      : d.roofShape === "ameias"
        ? MERLON_HEIGHT
        : 0;
  // O alto da parede, contando as ameias da muralha (sem telhado). É até onde a parede segura a luz.
  const wallTop = d.wallHeight + (h.battlements && d.roofShape === "nenhum" ? MERLON_HEIGHT : 0);
  return { ...d, rise, ridge: Math.max(wallTop, d.wallHeight + rise), wallTop };
}

function definedOnly<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** O perímetro da construção (fechada: a volta inteira; muralha: o comprimento da linha). */
export const housePerimeter = (h: House) => perimeter(h.outline, !h.open);

/** A largura de uma abertura (sem: 1 quadrado). */
export const openingWidth = (o: Opening) => o.width ?? 1;

/**
 * Os trechos da parede ao longo do perímetro, na ordem: parede (sem abertura) e aberturas. `from` e `to` em
 * posição no perímetro. Numa construção fechada, uma abertura que passa do fim continua no começo (o perímetro dá
 * a volta); aberturas que se sobrepõem a uma anterior são ignoradas.
 */
export function wallRuns(h: House): Array<{ from: number; to: number; opening?: Opening }> {
  const P = housePerimeter(h);
  const closed = !h.open;
  const gaps: Array<{ from: number; to: number; opening: Opening }> = [];
  for (const o of h.openings) {
    const w = Math.min(openingWidth(o), P);
    let a = o.at - w / 2;
    let b = o.at + w / 2;
    if (closed) {
      a = ((a % P) + P) % P;
      b = a + w;
    } else {
      a = Math.max(0, a);
      b = Math.min(P, b);
    }
    const parts: Array<[number, number]> = b <= P + 1e-9 ? [[a, Math.min(b, P)]] : [
      [a, P],
      [0, b - P],
    ];
    if (parts.some(([x, y]) => gaps.some((g) => x < g.to - 1e-6 && y > g.from + 1e-6))) continue;
    for (const [x, y] of parts) gaps.push({ from: x, to: y, opening: o });
  }
  gaps.sort((p, q) => p.from - q.from);
  const out: Array<{ from: number; to: number; opening?: Opening }> = [];
  let s = 0;
  for (const g of gaps) {
    if (g.from > s + 1e-6) out.push({ from: s, to: g.from });
    out.push(g);
    s = g.to;
  }
  if (s < P - 1e-6) out.push({ from: s, to: P });
  return out;
}

/**
 * Um trecho do perímetro cortado nos lados do contorno: um segmento reto por lado que ele atravessa. `cornerA` e
 * `cornerB` dizem se a ponta é uma quina (a parede continua no outro lado) ou o meio de um lado (beira de abertura,
 * ponta da muralha).
 */
export function runSegments(h: House, from: number, to: number): Array<{ a: Pt; b: Pt; edge: number; cornerA: boolean; cornerB: boolean }> {
  const out: Array<{ a: Pt; b: Pt; edge: number; cornerA: boolean; cornerB: boolean }> = [];
  const closed = !h.open;
  const es = edgesOf(h.outline, closed);
  es.forEach((e, i) => {
    const a = Math.max(from, e.start);
    const b = Math.min(to, e.start + e.len);
    if (b - a < 1e-6) return;
    const at = (s: number): Pt => [e.a[0] + e.dir[0] * (s - e.start), e.a[1] + e.dir[1] * (s - e.start)];
    // Quina: a ponta do lado, e não a ponta da muralha aberta.
    const startsAtVertex = Math.abs(a - e.start) < 1e-6;
    const endsAtVertex = Math.abs(b - (e.start + e.len)) < 1e-6;
    out.push({ a: at(a), b: at(b), edge: i, cornerA: startsAtVertex && (closed || i > 0), cornerB: endsAtVertex && (closed || i < es.length - 1) });
  });
  return out;
}

/**
 * As paredes contínuas, como linhas quebradas: a parede corre por baixo da janela e é cortada só nas portas. Cada
 * cadeia vai de uma porta (ou ponta da muralha) até a próxima, passando pelas quinas; `loop`: a volta inteira, sem
 * porta nenhuma (a última quina liga no primeiro ponto). Numa construção fechada, a cadeia que passa pelo primeiro
 * ponto do contorno continua (não é cortada ali). É o que o desenho usa para emendar as quinas.
 */
export function wallChains(h: House): Array<{ points: Pt[]; loop: boolean }> {
  const closed = !h.open;
  const P = housePerimeter(h);
  // Os trechos sólidos (sem porta), juntando os vizinhos.
  const solid: Array<[number, number]> = [];
  for (const r of wallRuns(h)) {
    if (r.opening?.kind === "porta") continue;
    const last = solid[solid.length - 1];
    if (last && Math.abs(last[1] - r.from) < 1e-6) last[1] = r.to;
    else solid.push([r.from, r.to]);
  }
  if (!solid.length) return [];
  if (closed && solid.length === 1 && solid[0]![0] < 1e-6 && solid[0]![1] > P - 1e-6) return [{ points: h.outline.map((p) => [p[0], p[1]] as Pt), loop: true }];
  // Fechada: o trecho que termina no fim do perímetro continua no que começa no zero.
  const spans: Array<Array<[number, number]>> = solid.map((s) => [s]);
  if (closed && spans.length > 1 && solid[0]![0] < 1e-6 && solid[solid.length - 1]![1] > P - 1e-6) {
    const first = spans.shift()!;
    spans[spans.length - 1]!.push(...first);
  }
  const starts = edgesOf(h.outline, closed).map((e) => e.start);
  return spans.map((parts) => {
    const pts: Pt[] = [];
    for (const [from, to] of parts) {
      if (!pts.length) pts.push(pointAt(h.outline, closed, from).p);
      // As quinas no caminho (o ponto 0, na volta, já entrou como fim do trecho anterior).
      starts.forEach((s, i) => {
        if (s > from + 1e-6 && s < to - 1e-6) pts.push(h.outline[i]!);
      });
      pts.push(to >= P - 1e-6 && closed ? h.outline[0]! : pointAt(h.outline, closed, to).p);
    }
    return { points: pts.map((p) => [p[0], p[1]] as Pt), loop: false };
  });
}

/** O ponto, a direção (da corda) e o "para dentro" de uma abertura: onde pôr a porta ou a janela. */
export function openingPlace(h: House, o: Opening): { center: Pt; a: Pt; b: Pt; dir: Pt; inward: Pt; width: number } {
  const w = openingWidth(o);
  const closed = !h.open;
  const a = pointAt(h.outline, closed, o.at - w / 2).p;
  const b = pointAt(h.outline, closed, o.at + w / 2).p;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { center: pointAt(h.outline, closed, o.at).p, a, b, dir, inward: [-dir[1], dir[0]], width: w };
}

/** A construção sob um ponto (em quadrados), a de cima primeiro. Muralha: perto da linha. */
export function houseAt(houses: House[], q: Pt): House | null {
  for (let i = houses.length - 1; i >= 0; i--) {
    const h = houses[i]!;
    if (h.open ? project(h.outline, false, q).dist <= Math.max(0.35, houseDims(h).wallThickness / 2 + 0.1) : contains(h.outline, q)) return h;
  }
  return null;
}

/**
 * A posição no perímetro da parede mais perto de um ponto (por dentro ou por fora), para pôr porta ou janela.
 * `null` se estiver longe (mais de `reach` quadrados além da espessura).
 */
export function nearestWall(h: House, q: Pt, reach = 0.6): number | null {
  const p = project(h.outline, !h.open, q);
  return p.dist <= reach + houseDims(h).wallThickness / 2 ? p.s : null;
}

/**
 * Onde a abertura fica de verdade, a partir do clique: ela não passa da ponta do lado (cabe inteira num lado, se o
 * lado for grande o bastante) e, com `snap`, encaixa nos quadrados do lado (o meio a 0,5, 1,5… do começo), como
 * as portas dos mapas de grade. Num lado curto (parede curva), fica onde foi clicada.
 */
export function openingSpot(h: House, s: number, width: number, snap: boolean): number {
  const closed = !h.open;
  const es = edgesOf(h.outline, closed);
  const P = es.reduce((t, e) => t + e.len, 0);
  const t = closed ? ((s % P) + P) % P : Math.max(width / 2, Math.min(P - width / 2, s));
  const e = es.find((x) => t >= x.start - 1e-9 && t <= x.start + x.len + 1e-9) ?? es[es.length - 1]!;
  if (e.len + 1e-6 < width) return t;
  let k = Math.max(width / 2, Math.min(e.len - width / 2, t - e.start));
  if (snap) {
    // O meio da abertura a meia largura de uma linha inteira (porta de 1: 0,5; porta de 2: 1).
    k = Math.round(k - width / 2) + width / 2;
    k = Math.max(width / 2, Math.min(e.len - width / 2, k));
  }
  return e.start + k;
}

/**
 * Clique de porta ou janela na posição `s` (já encaixada por openingSpot). Em cima de uma abertura que já existe:
 * janela tira; porta fechada abre, aberta tira; o outro tipo troca. Senão, põe uma nova.
 */
export function toggleOpening(h: House, s: number, kind: Opening["kind"], width = 1): House {
  const P = housePerimeter(h);
  const gap = (o: Opening) => {
    const d = Math.abs(o.at - s);
    return h.open ? d : Math.min(d, P - d);
  };
  const current = h.openings.find((o) => gap(o) < openingWidth(o) / 2);
  const rest = h.openings.filter((o) => o !== current);
  if (current?.kind === kind) {
    if (kind === "porta" && !current.aberta) return { ...h, openings: [...rest, { ...current, aberta: true }] };
    return { ...h, openings: rest };
  }
  const o: Opening = { at: round3(s), kind, ...(width !== 1 ? { width } : {}) };
  return { ...h, openings: [...rest, o] };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * As paredes de verdade para a Mesa (bloqueiam a visão), em quadrados: um segmento por trecho de parede em cada lado;
 * porta vira "porta" (abre e fecha); janela fica parede (não se passa, e por enquanto também não se vê através).
 */
export function wallsForMesa(h: House): Array<{ kind: "parede" | "porta"; aberta?: boolean; points: [Pt, Pt] }> {
  const out: Array<{ kind: "parede" | "porta"; aberta?: boolean; points: [Pt, Pt] }> = [];
  const doorsDone = new Set<Opening>();
  for (const run of wallRuns(h)) {
    const o = run.opening;
    if (o?.kind === "porta") {
      // A porta é uma só (a corda entre as pontas), mesmo que passe por uma quina ou pela volta do perímetro.
      if (doorsDone.has(o)) continue;
      doorsDone.add(o);
      const p = openingPlace(h, o);
      out.push({ kind: "porta", aberta: !!o.aberta, points: [p.a, p.b] });
      continue;
    }
    for (const sg of runSegments(h, run.from, run.to)) out.push({ kind: "parede", points: [sg.a, sg.b] });
  }
  return out;
}

/**
 * Uma construção guardada (de qualquer versão) no formato de agora, ou null se não der para entender. Mapas antigos
 * têm o retângulo (x, y, w, h) e as aberturas por lado (n, l, s, o) e quadrado; aqui viram o contorno de quatro
 * pontos (começando no canto de cima à esquerda, horário) e a posição no perímetro.
 */
export function normalizeHouse(raw: unknown): House | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown> & { openings?: unknown };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  let outline: Pt[] | null = null;
  if (Array.isArray(r.outline)) {
    const pts = r.outline.filter((p): p is Pt => Array.isArray(p) && num(p[0]) !== null && num(p[1]) !== null).map((p) => [p[0], p[1]] as Pt);
    if (pts.length >= (r.open ? 2 : 3)) outline = cleanOutline(pts, !r.open);
  }
  const legacy = outline === null;
  if (legacy) {
    const [x, y, w, h] = [num(r.x), num(r.y), num(r.w), num(r.h)];
    if (x === null || y === null || w === null || h === null || w <= 0 || h <= 0) return null;
    outline = rectShape(x, y, x + w, y + h);
  }
  if (!outline || outline.length < (r.open ? 2 : 3)) return null;
  const [w, hh] = legacy ? [num(r.w)!, num(r.h)!] : [0, 0];
  const openings: Opening[] = [];
  for (const o of Array.isArray(r.openings) ? (r.openings as Array<Record<string, unknown>>) : []) {
    if (!o || (o.kind !== "porta" && o.kind !== "janela")) continue;
    let at = num(o.at);
    if (at === null) continue;
    // Antigo: o quadrado `at` do lado, contado da esquerda para a direita ou de cima para baixo. O perímetro agora
    // anda n → l → s (da direita para a esquerda) → o (de baixo para cima).
    if (legacy) {
      const side = o.side;
      if (side === "n") at = at + 0.5;
      else if (side === "l") at = w + at + 0.5;
      else if (side === "s") at = w + hh + (w - at - 0.5);
      else if (side === "o") at = 2 * w + hh + (hh - at - 0.5);
      else continue;
    }
    const width = num(o.width);
    openings.push({ at, kind: o.kind, ...(width && width !== 1 ? { width } : {}), ...(o.aberta ? { aberta: true } : {}) });
  }
  const pick = <K extends keyof House>(k: K, ok: (v: unknown) => boolean) => (ok(r[k]) ? { [k]: r[k] } : {});
  const isNum = (v: unknown) => num(v) !== null;
  return {
    id: num(r.id) ?? 0,
    outline,
    ...(r.open ? { open: true } : {}),
    floor: typeof r.floor === "string" ? r.floor : "madeira",
    roof: typeof r.roof === "string" ? r.roof : "palha",
    ...pick("wall", (v) => typeof v === "string"),
    ...pick("colors", (v) => !!v && typeof v === "object"),
    openings,
    ...pick("wallHeight", isNum),
    ...pick("wallThickness", isNum),
    ...pick("roofShape", (v) => v === "quatro" || v === "duas" || v === "laje" || v === "ameias" || v === "nenhum"),
    ...pick("roofPitch", isNum),
    ...pick("eave", isNum),
    ...pick("level", (v) => isNum(v) && (v as number) > 0),
    ...pick("battlements", (v) => v === true),
  } as House;
}

/** Uma cópia funda (para desfazer): o contorno e as aberturas são listas novas. */
export const cloneHouse = (h: House): House => ({ ...h, outline: h.outline.map((p) => [p[0], p[1]] as Pt), openings: h.openings.map((o) => ({ ...o })), ...(h.colors ? { colors: { ...h.colors } } : {}) });

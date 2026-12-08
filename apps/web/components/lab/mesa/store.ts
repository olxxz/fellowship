"use client";

// Estado do protótipo, dividido entre as abas do mesmo navegador: o mestre numa aba, um jogador noutra, o chat
// numa janela à parte. Fica no localStorage; cada aba ouve o evento "storage" das outras. Antes de mudar, relê o
// que está gravado (outra aba pode ter mudado agora). Sem localStorage (aba anônima), vale só na aba.
import { DiceError, roll } from "@fellowship/core";
import type { RollPayload } from "@fellowship/db";
import { useSyncExternalStore } from "react";
import { type Ambience, actorById, initialState, type LabMessage, type LabState, LETTER, MASTER, sceneById } from "./data";

const KEY = "fellowship:lab-mesa";
const MAX_MESSAGES = 200;
const SERVER = initialState();

let state: LabState = SERVER;
let ready = false;
const listeners = new Set<() => void>();

function read(): LabState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LabState;
      if (parsed?.v === SERVER.v) return parsed;
    }
  } catch {
    // sem acesso: segue com o da memória
  }
  return ready ? state : initialState();
}

function ensure() {
  if (ready || typeof window === "undefined") return;
  state = read();
  ready = true;
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    state = read();
    listeners.forEach((l) => l());
  });
}

function update(fn: (s: LabState) => LabState) {
  ensure();
  state = fn(read());
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // cheio ou bloqueado: vale só nesta aba
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  ensure();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLab() {
  return useSyncExternalStore(
    subscribe,
    () => {
      ensure();
      return state;
    },
    () => SERVER,
  );
}

// ---------------------------------------------------------------------------------------------------------------

const uid = () => crypto.randomUUID();

function push(s: LabState, ...msgs: Array<Omit<LabMessage, "id" | "at">>): LabState {
  const at = Date.now();
  const added = msgs.map((m, i) => ({ ...m, id: uid(), at: at + i }));
  return { ...s, mensagens: [...s.mensagens, ...added].slice(-MAX_MESSAGES) };
}

export function nameOf(autor: string) {
  return autor === MASTER.id ? MASTER.nome : (actorById(autor)?.nome ?? "Alguém");
}
export function colorOf(autor: string) {
  return autor === MASTER.id ? MASTER.hex : (actorById(autor)?.hex ?? "#a0a1ab");
}

/** Rola no navegador (o protótipo não tem servidor; na Mesa de verdade o sorteio é no servidor). */
function rolled(autor: string, formula: string, label: string): RollPayload {
  const r = roll(formula);
  const actor = actorById(autor);
  return {
    formula: r.formula,
    label,
    total: r.total,
    modifier: r.modifier,
    dice: r.dice,
    ...(r.critical && { critical: r.critical }),
    character: { id: autor, name: actor?.nome ?? MASTER.nome, color: colorOf(autor), portrait_url: null },
  };
}

export const lab = {
  reset() {
    update(() => initialState());
  },
  scene(id: string) {
    update((s) => (s.cena === id ? s : push({ ...s, cena: id, ping: null }, { autor: MASTER.id, tipo: "narracao", texto: sceneById(id).abertura })));
  },
  ambience(sceneId: string, patch: Partial<Ambience>) {
    update((s) => ({ ...s, ambiente: { ...s.ambiente, [sceneId]: { ...sceneById(sceneId).ambiente, ...s.ambiente[sceneId], ...patch } } }));
  },
  move(id: string, x: number, y: number) {
    update((s) => ({ ...s, tokens: s.tokens.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
  },
  say(autor: string, texto: string, narracao = false) {
    const text = texto.trim().slice(0, 600);
    if (!text) return;
    update((s) => push(s, { autor, tipo: narracao ? "narracao" : "texto", texto: text }));
  },
  /** Rolagem livre ("/r 2d6+1"). Devolve o erro da fórmula, se houver. */
  roll(autor: string, formula: string, label = ""): string | null {
    try {
      const payload = rolled(autor, formula, label);
      update((s) => push(s, { autor, tipo: "rolagem", rolagem: payload }));
      return null;
    } catch (e) {
      return e instanceof DiceError ? e.message : "Não deu para rolar essa fórmula.";
    }
  },
  /**
   * Ação da ficha, com a regra automática: ataque com alvo compara com a defesa e, se acertar, rola o dano e tira
   * da vida; cura soma na vida do alvo (ou de quem cura), sem passar do máximo.
   */
  act(actorId: string, actionId: string, targetId: string | null) {
    const actor = actorById(actorId);
    const action = actor?.acoes.find((a) => a.id === actionId);
    if (!actor || !action) return;
    const target = targetId ? actorById(targetId) : undefined;
    update((s) => {
      if (action.tipo === "cura") {
        const who = target ?? actor;
        const r = rolled(actorId, action.formula, `${action.nome} em ${who.nome}`);
        const before = s.vida[who.id] ?? who.pvMax;
        const after = Math.min(who.pvMax, before + r.total);
        return push({ ...s, vida: { ...s.vida, [who.id]: after } }, { autor: actorId, tipo: "rolagem", rolagem: r }, { autor: MASTER.id, tipo: "sistema", texto: `${who.nome} recupera ${after - before} de vida.` });
      }
      const attack = rolled(actorId, action.formula, target && action.tipo === "ataque" ? `${action.nome} contra ${target.nome}` : action.nome);
      if (action.tipo !== "ataque" || !target || !action.dano) return push(s, { autor: actorId, tipo: "rolagem", rolagem: attack });
      const natural = attack.critical?.kind;
      const hits = natural === "success" || (natural !== "failure" && attack.total >= target.ca);
      if (!hits) return push(s, { autor: actorId, tipo: "rolagem", rolagem: attack }, { autor: MASTER.id, tipo: "sistema", texto: `${actor.nome} erra ${target.nome}.` });
      const damage = rolled(actorId, natural === "success" ? doubleDice(action.dano) : action.dano, `Dano em ${target.nome}`);
      const before = s.vida[target.id] ?? target.pvMax;
      const after = Math.max(0, before - damage.total);
      const fell = after === 0 ? (target.tipo === "monstro" ? " e cai." : " e cai inconsciente.") : ".";
      return push(
        { ...s, vida: { ...s.vida, [target.id]: after } },
        { autor: actorId, tipo: "rolagem", rolagem: attack },
        { autor: actorId, tipo: "rolagem", rolagem: damage },
        { autor: MASTER.id, tipo: "sistema", texto: `${actor.nome} acerta ${target.nome}: ${damage.total} de dano${fell}` },
      );
    });
  },
  hp(actorId: string, delta: number) {
    const a = actorById(actorId);
    if (!a) return;
    update((s) => ({ ...s, vida: { ...s.vida, [actorId]: Math.max(0, Math.min(a.pvMax, (s.vida[actorId] ?? a.pvMax) + delta)) } }));
  },
  resource(actorId: string, delta: number) {
    const max = actorById(actorId)?.recurso?.max ?? 0;
    update((s) => ({ ...s, recurso: { ...s.recurso, [actorId]: Math.max(0, Math.min(max, (s.recurso[actorId] ?? max) + delta)) } }));
  },
  nextTurn() {
    update((s) => {
      const { ordem } = s.combate;
      if (!s.combate.ativo || !ordem.length) return s;
      // Pula quem caiu.
      let vez = s.combate.vez;
      let rodada = s.combate.rodada;
      for (let i = 0; i < ordem.length; i++) {
        vez += 1;
        if (vez >= ordem.length) [vez, rodada] = [0, rodada + 1];
        if ((s.vida[ordem[vez]!] ?? 1) > 0) break;
      }
      const next = { ...s, combate: { ...s.combate, vez, rodada } };
      return rodada !== s.combate.rodada ? push(next, { autor: MASTER.id, tipo: "sistema", texto: `Rodada ${rodada}.` }) : next;
    });
  },
  combat(ativo: boolean) {
    update((s) => push({ ...s, combate: { ...s.combate, ativo, vez: 0, rodada: 1 } }, { autor: MASTER.id, tipo: "sistema", texto: ativo ? "Combate! Ordem de iniciativa definida." : "Fim do combate." }));
  },
  letter(show: boolean) {
    update((s) => (show ? push({ ...s, carta: LETTER.id }, { autor: MASTER.id, tipo: "sistema", texto: `O mestre mostra: ${LETTER.titulo}.` }) : { ...s, carta: null }));
  },
  ping(x: number, y: number, cor: string) {
    update((s) => ({ ...s, ping: { x, y, cor, at: Date.now() } }));
  },
};

/** Crítico: dobra os dados do dano ("1d8+4" vira "2d8+4"). */
function doubleDice(formula: string) {
  return formula.replace(/(\d*)d(\d+)/g, (_, n: string, sides: string) => `${(Number(n) || 1) * 2}d${sides}`);
}

"use client";

import { Button, IconButton, Popover } from "@fellowship/ui";
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import styles from "./Mesa.module.sass";

/**
 * Como cada um organiza a tela da Mesa (guardado neste aparelho). Arranjos prontos em vez de arrastar livre: as
 * peças nunca caem umas em cima das outras, em qualquer tamanho de tela.
 */
export interface MesaLayout {
  /** padrão: retratos no alto à esquerda, HUD embaixo à esquerda, chat à direita. espelhado: tudo do outro lado. */
  arranjo: "padrao" | "espelhado" | "chat-esquerda";
  retratos: boolean;
  hud: boolean;
  chat: boolean;
  /** Peças arrastadas para onde a pessoa quis (sem posição: a do arranjo). */
  pos: Record<string, PiecePos>;
}

/**
 * Onde a peça ficou: presa ao canto mais perto (h: esquerda/direita, v: alto/baixo), a x e y px dele. Guardar o canto
 * (e não a posição absoluta) mantém a peça no lugar quando a janela muda de tamanho. w e h: o tamanho dela ao soltar,
 * para nunca sair da tela.
 */
export interface PiecePos {
  h: "l" | "r";
  v: "t" | "b";
  x: number;
  y: number;
  w: number;
  ht: number;
}

/** As peças que dá para arrastar (o atributo data-peca de cada uma). */
export const PIECES = ["ferramentas", "retratos", "personagem", "chat", "barra"] as const;

const DEFAULT: MesaLayout = { arranjo: "padrao", retratos: true, hud: true, chat: true, pos: {} };
const KEY = "fellowship:mesa:layout";
const EVENT = "fellowship:mesa-layout";

function read(raw: string | null): MesaLayout {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<MesaLayout>) : {};
    return {
      arranjo: p.arranjo === "espelhado" || p.arranjo === "chat-esquerda" ? p.arranjo : "padrao",
      retratos: p.retratos !== false,
      hud: p.hud !== false,
      chat: p.chat !== false,
      pos: cleanPos(p.pos),
    };
  } catch {
    return DEFAULT;
  }
}

function cleanPos(raw: unknown): Record<string, PiecePos> {
  const out: Record<string, PiecePos> = {};
  if (!raw || typeof raw !== "object") return out;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(10000, Math.round(v))) : null);
  for (const id of PIECES) {
    const p = (raw as Record<string, Partial<PiecePos>>)[id];
    if (!p || (p.h !== "l" && p.h !== "r") || (p.v !== "t" && p.v !== "b")) continue;
    const [x, y, w, ht] = [n(p.x), n(p.y), n(p.w), n(p.ht)];
    if (x === null || y === null || w === null || ht === null) continue;
    out[id] = { h: p.h, v: p.v, x, y, w, ht };
  }
  return out;
}

export function useMesaLayout(): [MesaLayout, (l: MesaLayout) => void] {
  const raw = useSyncExternalStore(
    (fn) => {
      window.addEventListener("storage", fn);
      window.addEventListener(EVENT, fn);
      return () => {
        window.removeEventListener("storage", fn);
        window.removeEventListener(EVENT, fn);
      };
    },
    () => {
      try {
        return localStorage.getItem(KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const save = (l: MesaLayout) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(l));
    } catch {
      // Sem armazenamento (aba anônima): fica o padrão.
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return [read(raw), save];
}

/** Atributos para o palco: o CSS posiciona as peças a partir deles. */
export const layoutAttrs = (l: MesaLayout, editing = false) => ({
  "data-mesa-palco": "",
  "data-editando": editing ? "" : undefined,
  "data-arranjo": l.arranjo,
  "data-sem-retratos": l.retratos ? undefined : "",
  "data-sem-hud": l.hud ? undefined : "",
  "data-sem-chat": l.chat ? undefined : "",
});

const ARRANJOS: Array<{ id: MesaLayout["arranjo"]; nome: string; ajuda: string }> = [
  { id: "padrao", nome: "Padrão", ajuda: "Retratos no alto à esquerda, seu personagem embaixo à esquerda, chat à direita." },
  { id: "espelhado", nome: "Espelhado", ajuda: "Retratos à direita, personagem embaixo à direita, chat à esquerda." },
  { id: "chat-esquerda", nome: "Chat à esquerda", ajuda: "Retratos à esquerda, personagem embaixo à direita, chat à esquerda." },
];

export function LayoutButton({ layout, onChange, onEdit }: { layout: MesaLayout; onChange: (l: MesaLayout) => void; onEdit?: () => void }) {
  const set = (p: Partial<MesaLayout>) => onChange({ ...layout, ...p });
  return (
    <Popover.Root>
      <Popover.Trigger render={<IconButton variant="ghost" icon="move" label="Organizar a tela" />} />
      <Popover.Popup side="bottom" align="end" title="Organizar a tela">
        <div className={styles.layoutPanel}>
          <div className={styles.layoutChoices} role="radiogroup" aria-label="Arranjo">
            {ARRANJOS.map((a) => (
              <button key={a.id} type="button" role="radio" aria-checked={layout.arranjo === a.id} className={styles.layoutChoice} onClick={() => set({ arranjo: a.id })}>
                <span className={styles.layoutPreview} data-arranjo={a.id} aria-hidden="true">
                  <i data-p="retratos" />
                  <i data-p="hud" />
                  <i data-p="chat" />
                  <i data-p="barra" />
                </span>
                <strong>{a.nome}</strong>
                <span>{a.ajuda}</span>
              </button>
            ))}
          </div>
          <fieldset className={styles.layoutToggles}>
            <legend>Mostrar</legend>
            {(
              [
                ["retratos", "Retratos e câmeras"],
                ["hud", "Seu personagem (vida, mana…)"],
                ["chat", "Chat flutuante"],
              ] as const
            ).map(([k, nome]) => (
              <label key={k}>
                <input type="checkbox" checked={layout[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                {nome}
              </label>
            ))}
          </fieldset>
          {onEdit && (
            <Popover.Close
              render={
                <Button icon="move" variant="secondary" onClick={onEdit}>
                  Arrastar as peças
                </Button>
              }
            />
          )}
          <button type="button" className={styles.layoutReset} onClick={() => onChange(DEFAULT)}>
            Voltar ao padrão
          </button>
        </div>
      </Popover.Popup>
    </Popover.Root>
  );
}

/** Folga mínima entre a peça e a borda do palco. */
const GAP = 8;

/** A posição da peça (com um deslocamento) presa ao canto mais perto do palco. */
function pieceAt(el: HTMLElement, root: HTMLElement, dx: number, dy: number): PiecePos {
  const r = el.getBoundingClientRect();
  const s = root.getBoundingClientRect();
  const left = r.left - s.left + dx;
  const top = r.top - s.top + dy;
  const isLeft = left + r.width / 2 < s.width / 2;
  const isTop = top + r.height / 2 < s.height / 2;
  return {
    h: isLeft ? "l" : "r",
    v: isTop ? "t" : "b",
    x: Math.max(GAP, Math.round(isLeft ? left : s.width - left - r.width)),
    y: Math.max(GAP, Math.round(isTop ? top : s.height - top - r.height)),
    w: Math.round(r.width),
    ht: Math.round(r.height),
  };
}

const DESKTOP = "(min-width: 768px) and (min-height: 501px), (min-width: 768px) and (orientation: portrait), (min-width: 768px) and (pointer: fine)";

/**
 * As posições livres viram CSS (no computador; no celular o arranjo é fixo). `clamp` com o tamanho da peça a mantém
 * dentro do palco em qualquer janela. O chat guarda a altura (sem ela, cresceria com as mensagens).
 */
export function freeLayoutCss(pos: Record<string, PiecePos>): string {
  const rules = Object.entries(pos).map(([id, p]) => {
    const hx = `clamp(${GAP}px, ${p.x}px, calc(100% - ${p.w}px - ${GAP}px))`;
    const vy = `clamp(${GAP}px, ${p.y}px, calc(100% - ${p.ht}px - ${GAP}px))`;
    const h = p.h === "l" ? `left: ${hx} !important; right: auto !important;` : `right: ${hx} !important; left: auto !important;`;
    const v = p.v === "t" ? `top: ${vy} !important; bottom: auto !important;` : `bottom: ${vy} !important; top: auto !important;`;
    const size = id === "chat" ? `height: min(${p.ht}px, calc(100% - ${2 * GAP}px)) !important;` : "";
    return `[data-mesa-palco] [data-peca="${id}"] { ${h} ${v} ${size} transform: none !important; translate: none !important; }`;
  });
  return rules.length ? `@media ${DESKTOP} { ${rules.join(" ")} }` : "";
}

/**
 * Modo de arrastar: com ele ligado, cada peça ganha contorno e vai com o mouse (ou o dedo) para onde quiser. Ao
 * soltar, prende ao canto mais perto. Setas movem a última peça tocada (Shift: 32 px). Esc ou "Pronto" sai.
 */
export function LayoutEditor({ stage, layout, onChange, onDone }: { stage: RefObject<HTMLElement | null>; layout: MesaLayout; onChange: (l: MesaLayout) => void; onDone: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    let drag: { el: HTMLElement; id: string; sx: number; sy: number; dx: number; dy: number; pointer: number } | null = null;

    const commit = (el: HTMLElement, id: string, dx: number, dy: number) => {
      onChange({ ...layout, pos: { ...layout.pos, [id]: pieceAt(el, root, dx, dy) } });
    };

    const down = (e: PointerEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>("[data-peca]");
      if (!el || !root.contains(el) || e.button > 0) return;
      e.preventDefault();
      e.stopPropagation();
      const id = el.dataset.peca!;
      setPicked(id);
      drag = { el, id, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, pointer: e.pointerId };
      el.setPointerCapture(e.pointerId);
      el.dataset.arrastando = "";
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      drag.dx = e.clientX - drag.sx;
      drag.dy = e.clientY - drag.sy;
      // Direto no elemento, sem o React: o arrasto acompanha o mouse em todo quadro.
      drag.el.style.setProperty("translate", `${drag.dx}px ${drag.dy}px`, "important");
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const { el, id, dx, dy } = drag;
      drag = null;
      delete el.dataset.arrastando;
      el.style.removeProperty("translate");
      if (dx || dy) commit(el, id, dx, dy);
    };
    // Captura: o toque não chega aos botões e ao mapa por baixo enquanto organiza.
    root.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    const click = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-peca]")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    root.addEventListener("click", click, true);
    return () => {
      root.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      root.removeEventListener("click", click, true);
    };
  }, [stage, layout, onChange]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onDone();
      if (!picked || !e.key.startsWith("Arrow")) return;
      const el = stage.current?.querySelector<HTMLElement>(`[data-peca="${picked}"]`);
      if (!el) return;
      e.preventDefault();
      const step = e.shiftKey ? 32 : 8;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      const p = pieceAt(el, stage.current!, dx, dy);
      onChange({ ...layout, pos: { ...layout.pos, [picked]: p } });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [picked, stage, layout, onChange, onDone]);

  return (
    <div className={styles.layoutEditBar} role="toolbar" aria-label="Organizando a tela">
      <span>Arraste as peças para onde quiser. Setas movem a última tocada.</span>
      <Button variant="ghost" onClick={() => onChange({ ...layout, pos: {} })}>
        Voltar ao padrão
      </Button>
      <Button variant="primary" onClick={onDone}>
        Pronto
      </Button>
    </div>
  );
}
